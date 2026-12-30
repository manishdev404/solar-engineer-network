-- Goals that start from lists or map extractions, campaigns with several versions, and joining from a campaign link.
-- Run once in the Supabase SQL editor, after 013_joining_kit.sql.
-- The triggers of 001 stay as they are. The ones of 013 are replaced, so that a kit which an approved campaign has paid
-- for already is not counted a second time. Both limits stay: Rs 1,000 per engineer and Rs 50,000 in total.

-- ---------------------------------------------------------------- goals
-- The lists and map extractions a person chose. Null: search everywhere.
alter table runs add column if not exists sources jsonb;
-- How the companies of the goal divide, on that day. Later joins do not change it.
alter table runs add column if not exists audience jsonb;
-- 1 is the best company for the goal. Null: looked at, but not chosen.
alter table run_leads add column if not exists rank int;

-- ---------------------------------------------------------------- versions
-- One base email for a segment. The chosen one becomes the message of the campaign.
create table if not exists campaign_versions (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  number int not null check (number between 1 and 10),
  angle text not null,
  subject text not null,
  body text not null,
  prompt text,                            -- what a person asked for, when it was written again
  written_by text not null default 'ai' check (written_by in ('ai', 'person')),
  created_at timestamptz not null default now(),
  unique (campaign_id, number)
);
alter table campaigns add column if not exists version_id uuid references campaign_versions(id) on delete set null;
-- The second language of the campaign.
alter table campaigns add column if not exists language text check (language in ('te', 'mr', 'hi'));
-- Its companies are free for the next campaign from then on.
alter table campaigns add column if not exists ended_at timestamptz;

-- "body" is the email. Greeting, link and footer are added by code.
alter table campaign_templates add column if not exists subject text not null default '';
alter table campaign_templates add column if not exists whatsapp text not null default '';

-- ---------------------------------------------------------------- answers
alter table campaign_members add column if not exists response text
  check (response in ('interested', 'undecided', 'question', 'not_interested', 'unclear'));
alter table campaign_members add column if not exists response_text text;
alter table campaign_members add column if not exists responded_at timestamptz;

-- ---------------------------------------------------------------- budget with kits
-- The campaign that has paid for this kit. Null: it was given outside a campaign.
alter table kits_given add column if not exists campaign_id uuid references campaigns(id) on delete set null;

-- Everything that is spent or promised. A campaign counts with its whole offer, and its kits are part of that.
create or replace function committed_budget(p_except uuid default null) returns int
language sql stable as $$
  select (
    coalesce((select sum(greatest(c.total_cost, coalesce(k.cost, 0))) from campaigns c
      left join (select campaign_id, sum(cost) as cost from kits_given group by campaign_id) k on k.campaign_id = c.id
      where c.status in ('approved', 'sent') and c.id is distinct from p_except), 0)
    + coalesce((select sum(k.cost) from kits_given k left join campaigns c on c.id = k.campaign_id
      where c.id is null or c.status not in ('approved', 'sent')), 0)
  )::int;
$$;

-- What a campaign has given away already: rewards and the kits it paid for.
create or replace function given_by_campaign(p_campaign uuid) returns int
language sql stable as $$
  select (coalesce((select sum(amount) from rewards_issued where campaign_id = p_campaign), 0)
    + coalesce((select sum(cost) from kits_given where campaign_id = p_campaign), 0))::int;
$$;

create or replace function guard_kit() returns trigger
language plpgsql as $$
declare k joining_kit; v_rewards int; v_total int; v_campaign uuid;
begin
  if tg_op = 'UPDATE' then
    new.member_id := old.member_id; new.items := old.items; new.cost := old.cost;
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('claro_budget'));
  select * into k from joining_kit;
  if not found or jsonb_array_length(k.items) = 0 then raise exception 'NO_KIT'; end if;
  -- The database takes the kit and its price itself, so no caller can give other ones.
  new.items := array(select i->>'name' from jsonb_array_elements(k.items) i);
  new.cost := k.cost;
  if exists (select 1 from rewards_issued where member_id = new.member_id and kind = 'joining_kit') then raise exception 'HAS_A_KIT'; end if;
  select coalesce(sum(amount), 0) into v_rewards from rewards_issued where member_id = new.member_id;
  if v_rewards + new.cost > 1000 then raise exception 'OVER_PER_ENGINEER_LIMIT'; end if;

  -- Paid for by the campaign this member came from, as long as its approved offer has room for it.
  select c.id into v_campaign from members m join campaigns c on c.id = m.campaign_id
    where m.id = new.member_id and c.status in ('approved', 'sent')
      and c.rewards @> '[{"kind": "joining_kit"}]' and given_by_campaign(c.id) + new.cost <= c.total_cost;
  new.campaign_id := v_campaign;
  if v_campaign is null then
    v_total := committed_budget();
    if v_total + new.cost > 50000 then raise exception 'OVER_TOTAL_BUDGET: Rs % already used', v_total; end if;
  end if;
  return new;
end $$;

-- A reward must leave room for the kit of this member, and for the kits that its campaign has paid for.
create or replace function guard_reward_with_kit() returns trigger
language plpgsql as $$
declare v_kit int; v_rewards int; v_given int; v_budget int;
begin
  select coalesce(sum(cost), 0) into v_kit from kits_given where member_id = new.member_id;
  select coalesce(sum(amount), 0) into v_rewards from rewards_issued where member_id = new.member_id and id <> new.id;
  if v_kit > 0 and v_kit + v_rewards + new.amount > 1000 then raise exception 'OVER_PER_ENGINEER_LIMIT'; end if;
  select total_cost into v_budget from campaigns where id = new.campaign_id;
  v_given := given_by_campaign(new.campaign_id) - (case when tg_op = 'UPDATE' then old.amount else 0 end);
  if v_given + new.amount > v_budget then raise exception 'OVER_CAMPAIGN_BUDGET'; end if;
  return new;
end $$;

create or replace function guard_campaign_with_kits() returns trigger
language plpgsql as $$
declare v_total int := committed_budget();
begin
  if v_total > 50000 then raise exception 'OVER_TOTAL_BUDGET: Rs % with the joining kits', v_total; end if;
  return null;
end $$;

-- ---------------------------------------------------------------- joining from a campaign
-- Registers the company behind a campaign link and counts it for the campaign. All of it happens, or nothing.
create or replace function register_invited(p_invite uuid, p_token uuid, p_company jsonb, p_member jsonb, p_points jsonb)
returns uuid language plpgsql as $$
declare i campaign_members; v_status text; v_member uuid; v_message uuid;
begin
  select * into i from campaign_members where id = p_invite for update;
  if not found then raise exception 'BAD_LINK'; end if;
  select status into v_status from campaigns where id = i.campaign_id;
  if v_status not in ('approved', 'sent') then raise exception 'NOT_APPROVED'; end if;

  v_member := register_partner(p_token, p_company, p_member, p_points);
  update members set campaign_member_id = coalesce(campaign_member_id, i.id), campaign_id = coalesce(campaign_id, i.campaign_id)
    where id = v_member;
  update campaign_members set status = 'joined' where id = i.id;
  select id into v_message from messages where campaign_member_id = i.id and sent_at is not null order by sent_at desc limit 1;
  if v_message is not null then insert into message_events (message_id, event) values (v_message, 'joined'); end if;
  return v_member;
end $$;

-- ---------------------------------------------------------------- access
alter table campaign_versions enable row level security;
revoke all on campaign_versions from anon, authenticated;
grant all on campaign_versions to service_role;
revoke execute on function register_invited(uuid, uuid, jsonb, jsonb, jsonb), committed_budget(uuid), given_by_campaign(uuid) from public, anon, authenticated;
grant execute on function register_invited(uuid, uuid, jsonb, jsonb, jsonb), committed_budget(uuid), given_by_campaign(uuid) to service_role;
