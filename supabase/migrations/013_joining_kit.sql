-- The joining kit: the same small gifts for every company that registers as our partner.
-- Run once in the Supabase SQL editor, after 012_partners.sql.
-- It counts towards both limits, Rs 1,000 per engineer and Rs 50,000 in total. The triggers of 001 stay as they are,
-- and the ones here are added to them.

-- One row only: what is in the kit now. Prices are for our own team, and never in an email.
create table if not exists joining_kit (
  id boolean primary key default true check (id),
  items jsonb not null,                   -- [{"name": "T-shirt", "price": 285}]
  delivery int not null default 0 check (delivery >= 0),
  cost int not null default 0,            -- worked out below
  updated_at timestamptz not null default now()
);

create or replace function price_kit() returns trigger
language plpgsql as $$
declare i jsonb; v_cost int := new.delivery;
begin
  for i in select * from jsonb_array_elements(new.items) loop
    if coalesce(i->>'name', '') = '' or jsonb_typeof(i->'price') is distinct from 'number'
       or (i->>'price')::numeric < 0 or (i->>'price')::numeric > 1000
       or (i->>'price')::numeric <> trunc((i->>'price')::numeric) then
      raise exception 'INVALID_REWARD_AMOUNT';
    end if;
    v_cost := v_cost + (i->>'price')::numeric::int;
  end loop;
  if v_cost > 1000 then raise exception 'OVER_PER_ENGINEER_LIMIT: Rs % is more than Rs 1000', v_cost; end if;
  new.cost := v_cost;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists joining_kit_price on joining_kit;
create trigger joining_kit_price before insert or update on joining_kit for each row execute function price_kit();

-- A first kit. The T-shirt and the bottle are prices that Indian sellers listed online in December 2026.
-- The others are estimates. Change them on the "Joining kit" page once there is an offer from a supplier.
insert into joining_kit (items, delivery) values
  ('[{"name": "T-shirt", "price": 285}, {"name": "Water bottle", "price": 259}, {"name": "Bag", "price": 150}, {"name": "Cap", "price": 80}, {"name": "Notebook and pen", "price": 60}]', 120)
on conflict (id) do nothing;

-- One kit for one member. What was in it and what it cost stay as they were on that day.
create table if not exists kits_given (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null unique references members(id),
  items text[] not null default '{}',
  cost int not null default 0,
  posted_at timestamptz,                  -- a person has posted it
  created_at timestamptz not null default now()
);

create or replace function guard_kit() returns trigger
language plpgsql as $$
declare k joining_kit; v_rewards int; v_total int;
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
  select (select coalesce(sum(total_cost), 0) from campaigns where status in ('approved', 'sent'))
    + (select coalesce(sum(cost), 0) from kits_given) into v_total;
  if v_total + new.cost > 50000 then raise exception 'OVER_TOTAL_BUDGET: Rs % already used', v_total; end if;
  return new;
end $$;
drop trigger if exists kits_guard on kits_given;
create trigger kits_guard before insert or update on kits_given for each row execute function guard_kit();

-- A later reward from a campaign must leave room for the kit that this member has.
create or replace function guard_reward_with_kit() returns trigger
language plpgsql as $$
declare v_kit int; v_rewards int;
begin
  select coalesce(sum(cost), 0) into v_kit from kits_given where member_id = new.member_id;
  select coalesce(sum(amount), 0) into v_rewards from rewards_issued where member_id = new.member_id and id <> new.id;
  if v_kit > 0 and v_kit + v_rewards + new.amount > 1000 then raise exception 'OVER_PER_ENGINEER_LIMIT'; end if;
  return new;
end $$;
-- Its name comes after "rewards_guard", so that one runs first and takes the lock.
drop trigger if exists rewards_guard_kit on rewards_issued;
create trigger rewards_guard_kit before insert or update on rewards_issued for each row execute function guard_reward_with_kit();

-- An approval must leave room for the kits that were given already.
create or replace function guard_campaign_with_kits() returns trigger
language plpgsql as $$
declare v_total int;
begin
  select (select coalesce(sum(total_cost), 0) from campaigns where status in ('approved', 'sent'))
    + (select coalesce(sum(cost), 0) from kits_given) into v_total;
  if v_total > 50000 then raise exception 'OVER_TOTAL_BUDGET: Rs % with the joining kits', v_total; end if;
  return null;
end $$;
drop trigger if exists campaigns_kits on campaigns;
create trigger campaigns_kits after insert or update on campaigns
  for each row when (new.status = 'approved') execute function guard_campaign_with_kits();

alter table joining_kit enable row level security;
alter table kits_given enable row level security;
revoke all on joining_kit, kits_given from anon, authenticated;
grant all on joining_kit, kits_given to service_role;
