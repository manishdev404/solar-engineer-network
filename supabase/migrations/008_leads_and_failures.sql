-- The department of a list, the person's check of every email, and numbers for the data extraction page.
-- Run once in the Supabase SQL editor, after 007_contracts.sql.

-- Which department published the list. An empty "state" means all of India, or not known: each entry has its own address.
alter table data_sources add column if not exists department text;

-- A person reads every email before it could go anywhere. "email_step" is on the company too, so that the list can filter by it.
alter table lead_emails add column if not exists approved_at timestamptz;
alter table lead_emails add column if not exists approved_by text;
alter table businesses add column if not exists email_step text check (email_step in ('to_check', 'approved'));
update businesses b set email_step = 'to_check'
where email_step is null and exists (select 1 from lead_emails e where e.business_id = b.id and e.sent_at is null);

-- Replaces the function of 007. New: an email that no person approved can never be recorded as sent.
create or replace function guard_lead_email() returns trigger
language plpgsql as $$
declare v_test boolean; v_out timestamptz;
begin
  if new.direction <> 'out' or new.sent_at is null then return new; end if;
  if tg_op = 'UPDATE' and old.sent_at is not null then return new; end if;
  if new.sent_by is null then raise exception 'SENDER_REQUIRED'; end if;
  if new.approved_at is null then raise exception 'EMAIL_NOT_APPROVED'; end if;
  select is_test, opted_out_at into v_test, v_out from businesses where id = new.business_id;
  if v_out is not null then raise exception 'OPTED_OUT'; end if;
  if not v_test then raise exception 'REAL_BUSINESS_CANNOT_BE_MESSAGED'; end if;
  return new;
end $$;

-- One line for each list and state: how many entries, how many companies, and how many of those are still incomplete.
create or replace view dataset_numbers with (security_invoker = true) as
select c.data_source_id, b.state, count(*)::int as entries, count(distinct b.id)::int as companies,
  count(distinct b.id) filter (where b.closed_as is null and b.emailed_at is null and b.opted_out_at is null and (
    b.phone is null or b.email is null or b.address is null or b.district is null or b.state is null or b.pincode is null
    or b.latest_verdict is null))::int as failures
from contracts c join businesses b on b.id = c.business_id
where c.data_source_id is not null
group by c.data_source_id, b.state;
revoke all on dataset_numbers from anon, authenticated;
grant select on dataset_numbers to service_role;
