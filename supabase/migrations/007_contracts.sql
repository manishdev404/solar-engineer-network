-- One company, any number of government contracts. Matching by GSTIN, phone or email.
-- Run once in the Supabase SQL editor, after 006_lead_emails.sql.

create table if not exists contracts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  data_source_id uuid references data_sources(id),
  run_id uuid references runs(id) on delete set null,
  listed_name text not null,              -- the company name as this list writes it
  number text,
  work text,
  authority text,
  value text,                             -- as written, because lists use lakh, crore or kW
  given_text text,                        -- the date as written
  given_on date,                          -- the same date, only when code could read it as one exact day
  details text not null default '',
  source_url text not null check (source_url ~ '^https?://'),
  evidence_text text not null,            -- the exact entry we read
  evidence_hash text generated always as (md5(evidence_text)) stored,
  created_at timestamptz not null default now(),
  unique (business_id, source_url, evidence_hash)
);
create index if not exists contracts_entry on contracts (source_url, listed_name);

alter table contracts enable row level security;
revoke all on contracts from anon, authenticated;
grant all on contracts to service_role;

-- Every entry of a list that was read before becomes a contract of its company.
insert into contracts (business_id, data_source_id, run_id, listed_name, details, source_url, evidence_text, created_at)
select s.business_id, s.data_source_id, s.run_id, coalesce(s.extracted->>'name', b.name), coalesce(s.extracted->>'metadata', ''),
       s.source_url, s.evidence_text, s.fetched_at
from business_sources s join businesses b on b.id = s.business_id
where s.data_source_id is not null
on conflict do nothing;

-- The email now counts too, and the same full name in another district is compared as well.
create index if not exists businesses_email on businesses (email);
drop function if exists find_duplicates(text, text, text, text, text);
create or replace function find_duplicates(
  p_name text, p_district text, p_pincode text, p_gstin text, p_phone text, p_email text default null
) returns table (business_id uuid, reason text, score real)
language sql stable as $$
  select b.id,
    case
      when p_gstin is not null and b.gstin = p_gstin then 'same_gstin'
      when p_phone is not null and b.phone = p_phone then 'same_phone'
      when p_email is not null and b.email = p_email then 'same_email'
      else 'similar_name'
    end,
    similarity(b.name_normalized, p_name)
  from businesses b
  where b.merged_into is null and not b.is_test
    and (
      (p_gstin is not null and b.gstin = p_gstin)
      or (p_phone is not null and b.phone = p_phone)
      or (p_email is not null and b.email = p_email)
      or b.name_normalized = p_name
      or (similarity(b.name_normalized, p_name) >= 0.45
          and (b.pincode = p_pincode or b.district = p_district))
    )
  order by coalesce(b.gstin = p_gstin, false) desc,
           coalesce(b.phone = p_phone, false) desc,
           coalesce(b.email = p_email, false) desc,
           3 desc
  limit 5;
$$;
grant execute on function find_duplicates(text, text, text, text, text, text) to service_role;

-- Stricter than 006: no email to a real business can be recorded as sent, whoever sent it.
create or replace function guard_lead_email() returns trigger
language plpgsql as $$
declare v_test boolean; v_out timestamptz;
begin
  if new.direction <> 'out' or new.sent_at is null then return new; end if;
  if tg_op = 'UPDATE' and old.sent_at is not null then return new; end if;
  if new.sent_by is null then raise exception 'SENDER_REQUIRED'; end if;
  select is_test, opted_out_at into v_test, v_out from businesses where id = new.business_id;
  if v_out is not null then raise exception 'OPTED_OUT'; end if;
  if not v_test then raise exception 'REAL_BUSINESS_CANNOT_BE_MESSAGED'; end if;
  return new;
end $$;

-- Replaces the function of 006. A merge now also moves the contracts to the company that stays.
create or replace function keep_lead_stage() returns trigger
language plpgsql as $$
begin
  update businesses set
    emailed_at = coalesce(emailed_at, new.emailed_at),
    closed_at = case when closed_as is null then new.closed_at else closed_at end,
    closed_as = coalesce(closed_as, new.closed_as),
    response = case when responded_at is null then new.response else response end,
    response_level = case when responded_at is null then new.response_level else response_level end,
    responded_at = coalesce(responded_at, new.responded_at)
  where id = new.merged_into;
  delete from lead_emails where business_id = new.id and sent_at is null;
  update lead_emails set business_id = new.merged_into where business_id = new.id;
  update contracts c set business_id = new.merged_into
  where c.business_id = new.id and not exists (
    select 1 from contracts x where x.business_id = new.merged_into
      and x.source_url = c.source_url and x.evidence_hash = c.evidence_hash);
  delete from contracts where business_id = new.id;
  return null;
end $$;
