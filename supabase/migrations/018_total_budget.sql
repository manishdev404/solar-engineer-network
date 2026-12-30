-- 018_total_budget.sql: the total budget goes from Rs 50,000 to Rs 1,00,000, for 100 engineers at up to Rs 1,000 each.
-- Run once in the Supabase SQL editor, after 017_email_queue.sql.
-- Only the total changes. The limit of Rs 1,000 for each engineer, the triggers and the lock stay as they are.
-- Do not run 001, 013 or 014 again after this: they would set the old total again.

-- ---------------------------------------------------------------- campaigns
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
  if v_per::bigint * new.engineer_count > 100000 then
    raise exception 'OVER_TOTAL_BUDGET: this campaign alone is over Rs 100000';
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
    if v_committed + new.total_cost > 100000 then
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

-- ---------------------------------------------------------------- KITS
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
    if v_total + new.cost > 100000 then raise exception 'OVER_TOTAL_BUDGET: Rs % already used', v_total; end if;
  end if;
  return new;
end $$;

create or replace function guard_campaign_with_kits() returns trigger
language plpgsql as $$
declare v_total int := committed_budget();
begin
  if v_total > 100000 then raise exception 'OVER_TOTAL_BUDGET: Rs % with the joining kits', v_total; end if;
  return null;
end $$;
