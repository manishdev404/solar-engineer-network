-- The trust score, the emails to a lead, and what the lead answered.
-- Run once in the Supabase SQL editor, after 005_lead_stages.sql.

alter table businesses add column if not exists trust_score int check (trust_score between 1 and 100);
alter table businesses add column if not exists responded_at timestamptz;
alter table businesses add column if not exists response text
  check (response in ('interested', 'undecided', 'question', 'not_interested', 'unclear'));
alter table businesses add column if not exists response_level text check (response_level in ('high', 'medium', 'low'));

create table if not exists lead_emails (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  direction text not null check (direction in ('out', 'in')),
  sent_by text check (sent_by in ('app', 'person')),
  address text not null,                  -- where it went to, or came from
  subject text not null,
  body text not null,
  message_id text unique,                 -- from the mail header, so a reply finds its email and is stored once
  sent_at timestamptz,                    -- empty means: still a draft
  response text check (response in ('interested', 'undecided', 'question', 'not_interested', 'unclear')),
  response_level text check (response_level in ('high', 'medium', 'low')),
  response_quote text,                    -- the words in the reply that show it
  created_at timestamptz not null default now(),
  check (direction = 'out' or sent_at is not null)
);
create index if not exists lead_emails_business on lead_emails (business_id, created_at);
create unique index if not exists lead_emails_one_draft on lead_emails (business_id) where sent_at is null;

-- The same rule as for campaign messages: this app emails only testers. A person may email a business
-- from their own mailbox and record it here. Nobody emails a business that opted out.
create or replace function guard_lead_email() returns trigger
language plpgsql as $$
declare v_test boolean; v_out timestamptz;
begin
  if new.direction <> 'out' or new.sent_at is null then return new; end if;
  if tg_op = 'UPDATE' and old.sent_at is not null then return new; end if;
  if new.sent_by is null then raise exception 'SENDER_REQUIRED'; end if;
  select is_test, opted_out_at into v_test, v_out from businesses where id = new.business_id;
  if v_out is not null then raise exception 'OPTED_OUT'; end if;
  if new.sent_by = 'app' and not v_test then raise exception 'REAL_BUSINESS_CANNOT_BE_MESSAGED'; end if;
  return new;
end $$;
drop trigger if exists lead_emails_guard on lead_emails;
create trigger lead_emails_guard before insert or update on lead_emails
  for each row execute function guard_lead_email();

alter table lead_emails enable row level security;
revoke all on lead_emails from anon, authenticated;
grant all on lead_emails to service_role;

-- Replaces the function of 005. A merge now also keeps the answer and moves the emails.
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
  return null;
end $$;
drop trigger if exists businesses_keep_stage on businesses;
create trigger businesses_keep_stage after update of merged_into on businesses
  for each row when (new.merged_into is not null) execute function keep_lead_stage();
