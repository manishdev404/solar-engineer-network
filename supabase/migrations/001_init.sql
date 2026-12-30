-- Test ABC Engineer Network: initial schema
-- Save as supabase/migrations/001_init.sql and run it once in the Supabase SQL editor.
-- Money is stored in whole rupees.

create extension if not exists pg_trgm;

-- ---------------------------------------------------------------- sources
create table data_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  url text not null unique,
  kind text not null check (kind in ('html', 'pdf', 'csv')),
  state text,
  districts text[] not null default '{}',
  hint text,                              -- the admin's description of the page
  recipe jsonb,                           -- learned once from about 10 entries
  status text not null default 'draft' check (status in ('draft', 'ready', 'broken')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- runs and logs
create table runs (
  id uuid primary key default gen_random_uuid(),
  goal text not null,
  plan jsonb,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'failed')),
  error text,
  created_by uuid,
  heartbeat_at timestamptz,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);

create table run_steps (
  id bigint generated always as identity primary key,
  run_id uuid not null references runs(id) on delete cascade,
  node text not null,                     -- plan, scout, dedupe, analyst ...
  tool text,
  status text not null check (status in ('started', 'ok', 'skipped', 'failed')),
  summary text not null,                  -- one plain sentence for the live log
  detail jsonb not null default '{}',
  model text,
  tokens_in int not null default 0,
  tokens_out int not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  duration_ms int,
  created_at timestamptz not null default now()
);
create index on run_steps (run_id, id);

-- ---------------------------------------------------------------- businesses
create table businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_normalized text not null,
  kind text not null default 'unknown'
    check (kind in ('company', 'contractor', 'agency', 'unknown')),
  gstin text,
  phone text,                             -- digits only, 10 digits
  email text,
  website text,
  address text,
  district text,
  state text,
  registered_state text,
  pincode text,
  services text[] not null default '{}',
  google_place_id text,                   -- the only Google data we store
  latest_score int check (latest_score between 0 and 100),
  latest_verdict text,
  needs_review boolean not null default false,
  review_reasons text[] not null default '{}',
  is_test boolean not null default false, -- testers, never counted as leads
  opted_out_at timestamptz,
  merged_into uuid references businesses(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index businesses_gstin_live on businesses (gstin)
  where gstin is not null and merged_into is null;
create index on businesses (phone);
create index on businesses (state, district);
create index businesses_name_trgm on businesses using gin (name_normalized gin_trgm_ops);

create table business_sources (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  data_source_id uuid references data_sources(id),
  run_id uuid references runs(id) on delete set null,
  source_url text not null check (source_url ~ '^https?://'),
  evidence_text text not null,            -- the exact row or lines we read
  extracted jsonb not null,
  fetched_at timestamptz not null default now(),
  unique (business_id, source_url)
);

create table run_leads (
  run_id uuid not null references runs(id) on delete cascade,
  business_id uuid not null references businesses(id) on delete cascade,
  primary key (run_id, business_id)
);

create table duplicate_candidates (
  id uuid primary key default gen_random_uuid(),
  business_a uuid not null references businesses(id) on delete cascade,
  business_b uuid not null references businesses(id) on delete cascade,
  similarity real,
  reason text not null,
  status text not null default 'open' check (status in ('open', 'merged', 'different')),
  created_at timestamptz not null default now(),
  check (business_a < business_b),
  unique (business_a, business_b)
);

-- ---------------------------------------------------------------- evidence and scores
create table checks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  check_name text not null check (check_name in
    ('official_list', 'registration', 'address', 'reachable', 'activity')),
  result text not null check (result in ('pass', 'fail', 'unknown')),
  detail text not null,
  source_url text,
  checked_by text not null default 'ai' check (checked_by in ('ai', 'human')),
  checked_at timestamptz not null default now(),
  -- a pass or fail must be traceable; only "unknown" may have no link
  check (result = 'unknown' or source_url is not null)
);
create index on checks (business_id, check_name, checked_at desc);

create table score_history (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  score int check (score between 0 and 100),
  verdict text not null check (verdict in
    ('strong', 'moderate', 'needs_review', 'not_enough_evidence')),
  reasons jsonb not null,
  created_at timestamptz not null default now(),
  check ((verdict = 'not_enough_evidence') = (score is null))
);

-- ---------------------------------------------------------------- campaigns
create table campaigns (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references runs(id) on delete set null,
  segment_name text not null,
  segment_reason text not null,
  angle text not null,
  rewards jsonb not null,                 -- [{"kind":"joining_kit","amount":300}]
  offer_reason text not null,
  engineer_count int not null check (engineer_count > 0),
  per_engineer int not null default 0,    -- calculated by trigger
  total_cost int not null default 0,      -- calculated by trigger
  status text not null default 'draft'
    check (status in ('draft', 'approved', 'rejected', 'sent')),
  approved_by uuid,
  approved_at timestamptz,
  reject_reason text,
  created_at timestamptz not null default now()
);

create table campaign_templates (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  language text not null check (language in ('en', 'te', 'mr', 'hi')),
  kind text not null check (kind in ('first', 'follow_up')),
  body text not null,
  unique (campaign_id, language, kind)
);

create table campaign_members (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  business_id uuid not null references businesses(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),  -- join link
  status text not null default 'pending' check (status in
    ('pending', 'held', 'sent', 'opened', 'joined', 'ignored', 'opted_out')),
  hold_reason text,
  unique (campaign_id, business_id)
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  campaign_member_id uuid not null references campaign_members(id) on delete cascade,
  channel text not null check (channel in ('email', 'whatsapp_preview')),
  kind text not null check (kind in ('first', 'follow_up')),
  language text not null,
  body text not null,
  sent_at timestamptz,
  metadata jsonb not null default '{}',
  unique (campaign_member_id, channel, kind)
);

create table message_events (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references messages(id) on delete cascade,
  event text not null check (event in
    ('sent', 'opened', 'joined', 'ignored', 'opted_out')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- people who joined
create table members (
  id uuid primary key default gen_random_uuid(),
  campaign_member_id uuid unique references campaign_members(id) on delete set null,
  campaign_id uuid references campaigns(id) on delete set null,
  full_name text not null,
  display_name text not null,             -- the only name shown publicly
  phone text not null unique,             -- never shown on the leaderboard
  district text not null,
  skills text[] not null default '{}',
  consent_text text not null,
  consent_at timestamptz not null,
  referral_code text not null unique default substr(md5(gen_random_uuid()::text), 1, 8),
  referred_by uuid references members(id) on delete set null,
  opted_out_at timestamptz,
  created_at timestamptz not null default now()
);

create table point_events (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  reason text not null,
  points int not null,
  created_at timestamptz not null default now()
);

create table rewards_issued (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  campaign_id uuid not null references campaigns(id),
  kind text not null,
  amount int not null check (amount >= 0),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------- learning, hand check, audit
create table learnings (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  metrics jsonb not null,
  suggestions jsonb not null,
  created_at timestamptz not null default now()
);

create table hand_checks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) on delete set null,
  output_type text not null,              -- extraction, duplicate, check, segment
  ai_output text not null,
  is_correct boolean not null,
  correct_value text,
  note text,
  checked_at timestamptz not null default now()
);

create table audit_log (
  id bigint generated always as identity primary key,
  actor text not null,                    -- user id, 'ai' or 'system'
  action text not null,
  entity text not null,
  entity_id uuid,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- ================================================================ RULES IN CODE

-- 1. Offer limits: Rs 1,000 per engineer, Rs 50,000 over all approved campaigns.
create or replace function enforce_campaign_rules() returns trigger
language plpgsql as $$
declare
  r jsonb;
  v_per int := 0;
  v_committed int;
begin
  if tg_op = 'INSERT' and new.status <> 'draft' then
    raise exception 'CAMPAIGN_MUST_START_AS_DRAFT';
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'sent' and new.status <> 'sent' then
      raise exception 'SENT_CAMPAIGN_IS_FINAL';
    end if;
    if old.status in ('approved', 'sent') and new.status in ('approved', 'sent')
       and (new.rewards, new.engineer_count, new.angle)
           is distinct from (old.rewards, old.engineer_count, old.angle) then
      raise exception 'APPROVED_CAMPAIGN_IS_LOCKED';
    end if;
    if new.status = 'sent' and old.status not in ('approved', 'sent') then
      raise exception 'NOT_APPROVED';
    end if;
  end if;

  if jsonb_typeof(new.rewards) <> 'array' or jsonb_array_length(new.rewards) = 0 then
    raise exception 'REWARDS_MUST_BE_A_LIST';
  end if;
  for r in select * from jsonb_array_elements(new.rewards) loop
    if jsonb_typeof(r->'amount') is distinct from 'number'
       or (r->>'amount')::numeric < 0
       or (r->>'amount')::numeric > 1000
       or (r->>'amount')::numeric <> trunc((r->>'amount')::numeric) then
      raise exception 'INVALID_REWARD_AMOUNT';
    end if;
    v_per := v_per + (r->>'amount')::numeric::int;
  end loop;

  if v_per > 1000 then
    raise exception 'OVER_PER_ENGINEER_LIMIT: Rs % is more than Rs 1000', v_per;
  end if;
  if v_per::bigint * new.engineer_count > 50000 then
    raise exception 'OVER_TOTAL_BUDGET: this campaign alone is over Rs 50000';
  end if;
  new.per_engineer := v_per;
  new.total_cost := v_per * new.engineer_count;

  if new.status = 'approved' then
    if new.approved_by is null then
      raise exception 'APPROVER_REQUIRED';
    end if;
    -- one approval at a time, so two clicks cannot cross the budget together
    perform pg_advisory_xact_lock(hashtext('claro_budget'));
    select coalesce(sum(total_cost), 0) into v_committed
      from campaigns where status in ('approved', 'sent') and id <> new.id;
    if v_committed + new.total_cost > 50000 then
      raise exception 'OVER_TOTAL_BUDGET: Rs % already committed, Rs % requested',
        v_committed, new.total_cost;
    end if;
    new.approved_at := coalesce(new.approved_at, now());
  elsif new.status in ('draft', 'rejected') then
    new.approved_by := null;
    new.approved_at := null;
  end if;
  return new;
end $$;

create trigger campaigns_rules before insert or update on campaigns
  for each row execute function enforce_campaign_rules();

-- 2. Message text cannot change after approval.
create or replace function lock_templates() returns trigger
language plpgsql as $$
declare v_status text;
begin
  select status into v_status from campaigns
    where id = case when tg_op = 'DELETE' then old.campaign_id else new.campaign_id end;
  if v_status in ('approved', 'sent') then
    raise exception 'APPROVED_CAMPAIGN_IS_LOCKED';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create trigger templates_locked before insert or update or delete on campaign_templates
  for each row execute function lock_templates();

-- 3. Only testers, only approved campaigns, never someone who opted out.
create or replace function guard_send() returns trigger
language plpgsql as $$
declare v_status text; v_test boolean; v_out timestamptz;
begin
  if new.sent_at is null then return new; end if;
  if tg_op = 'UPDATE' and old.sent_at is not null then return new; end if;
  select c.status, b.is_test, b.opted_out_at into v_status, v_test, v_out
    from campaign_members cm
    join campaigns c on c.id = cm.campaign_id
    join businesses b on b.id = cm.business_id
    where cm.id = new.campaign_member_id;
  if v_status not in ('approved', 'sent') then raise exception 'NOT_APPROVED'; end if;
  if not v_test then raise exception 'REAL_BUSINESS_CANNOT_BE_MESSAGED'; end if;
  if v_out is not null then raise exception 'OPTED_OUT'; end if;
  return new;
end $$;

create trigger messages_guard before insert or update on messages
  for each row execute function guard_send();

-- 4. Rewards actually given also stay inside both limits.
create or replace function guard_reward() returns trigger
language plpgsql as $$
declare v_member int; v_campaign int; v_budget int; v_status text;
begin
  perform pg_advisory_xact_lock(hashtext('claro_budget'));
  select coalesce(sum(amount), 0) into v_member
    from rewards_issued where member_id = new.member_id and id <> new.id;
  if v_member + new.amount > 1000 then
    raise exception 'OVER_PER_ENGINEER_LIMIT';
  end if;
  select total_cost, status into v_budget, v_status
    from campaigns where id = new.campaign_id;
  if v_status not in ('approved', 'sent') then raise exception 'NOT_APPROVED'; end if;
  select coalesce(sum(amount), 0) into v_campaign
    from rewards_issued where campaign_id = new.campaign_id and id <> new.id;
  if v_campaign + new.amount > v_budget then
    raise exception 'OVER_CAMPAIGN_BUDGET';
  end if;
  return new;
end $$;

create trigger rewards_guard before insert or update on rewards_issued
  for each row execute function guard_reward();

-- ================================================================ HELPERS

-- Possible duplicates for one new record. It only suggests; it never merges.
create or replace function find_duplicates(
  p_name text, p_district text, p_pincode text, p_gstin text, p_phone text
) returns table (business_id uuid, reason text, score real)
language sql stable as $$
  select b.id,
    case
      when p_gstin is not null and b.gstin = p_gstin then 'same_gstin'
      when p_phone is not null and b.phone = p_phone then 'same_phone'
      else 'similar_name'
    end,
    similarity(b.name_normalized, p_name)
  from businesses b
  where b.merged_into is null and not b.is_test
    and (
      (p_gstin is not null and b.gstin = p_gstin)
      or (p_phone is not null and b.phone = p_phone)
      or (similarity(b.name_normalized, p_name) >= 0.45
          and (b.pincode = p_pincode or b.district = p_district))
    )
  order by (p_gstin is not null and b.gstin = p_gstin) desc,
           (p_phone is not null and b.phone = p_phone) desc,
           3 desc
  limit 5;
$$;

-- Merge p_drop into p_keep. Nothing is deleted, and the audit row lists what moved.
create or replace function merge_businesses(p_keep uuid, p_drop uuid, p_actor text)
returns void language plpgsql as $$
declare k businesses; d businesses; v_sources uuid[]; v_members uuid[];
begin
  if p_keep = p_drop then raise exception 'SAME_BUSINESS'; end if;
  perform 1 from businesses where id in (p_keep, p_drop) order by id for update;
  select * into k from businesses where id = p_keep and merged_into is null;
  if not found then raise exception 'KEEP_NOT_FOUND'; end if;
  select * into d from businesses where id = p_drop and merged_into is null;
  if not found then raise exception 'DROP_NOT_FOUND'; end if;
  if k.is_test <> d.is_test then raise exception 'CANNOT_MIX_TEST_AND_REAL'; end if;

  update businesses set merged_into = p_keep, updated_at = now() where id = p_drop;

  with moved as (
    update business_sources s set business_id = p_keep
    where s.business_id = p_drop and not exists (
      select 1 from business_sources x
      where x.business_id = p_keep and x.source_url = s.source_url)
    returning s.id)
  select coalesce(array_agg(id), '{}') into v_sources from moved;

  update checks set business_id = p_keep where business_id = p_drop;
  insert into run_leads select run_id, p_keep from run_leads
    where business_id = p_drop on conflict do nothing;
  delete from run_leads where business_id = p_drop;

  with moved as (
    update campaign_members m set business_id = p_keep
    where m.business_id = p_drop and not exists (
      select 1 from campaign_members x
      where x.business_id = p_keep and x.campaign_id = m.campaign_id)
    returning m.id)
  select coalesce(array_agg(id), '{}') into v_members from moved;
  update campaign_members set status = 'held', hold_reason = 'merged duplicate'
    where business_id = p_drop and status = 'pending';

  update businesses set
    gstin = coalesce(k.gstin, d.gstin),
    phone = coalesce(k.phone, d.phone),
    email = coalesce(k.email, d.email),
    website = coalesce(k.website, d.website),
    address = coalesce(k.address, d.address),
    district = coalesce(k.district, d.district),
    state = coalesce(k.state, d.state),
    registered_state = coalesce(k.registered_state, d.registered_state),
    pincode = coalesce(k.pincode, d.pincode),
    google_place_id = coalesce(k.google_place_id, d.google_place_id),
    services = array(select distinct unnest(k.services || d.services)),
    opted_out_at = coalesce(k.opted_out_at, d.opted_out_at),
    needs_review = k.needs_review or d.needs_review
      or (k.gstin <> d.gstin) is true or (k.phone <> d.phone) is true
      or (k.pincode <> d.pincode) is true,
    review_reasons = array(select distinct unnest(
      k.review_reasons || d.review_reasons
      || case when (k.gstin <> d.gstin) is true then array['gstin conflict'] else '{}' end
      || case when (k.phone <> d.phone) is true then array['phone conflict'] else '{}' end
      || case when (k.pincode <> d.pincode) is true then array['pincode conflict'] else '{}' end)),
    updated_at = now()
  where id = p_keep;

  update duplicate_candidates set status = 'merged'
    where business_a = least(p_keep, p_drop) and business_b = greatest(p_keep, p_drop);
  insert into audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'merge', 'business', p_keep, jsonb_build_object(
    'dropped', p_drop, 'moved_sources', v_sources,
    'moved_members', v_members, 'before', to_jsonb(k)));
end $$;

-- Public leaderboard: no phone, no full name, no address.
create view leaderboard with (security_invoker = true) as
select m.district, m.display_name,
  coalesce(sum(p.points), 0)::int as points,
  rank() over (partition by m.district
               order by coalesce(sum(p.points), 0) desc)::int as position
from members m left join point_events p on p.member_id = m.id
where m.opted_out_at is null
group by m.id;

-- ================================================================ ACCESS
-- RLS on with no policies: the public anon key can read nothing.
-- Only the backend's service role key can reach these tables.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
