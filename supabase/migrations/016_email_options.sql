-- The first emails that a person chooses from: two in English and two in the language of the company.
-- Run once in the Supabase SQL editor, after 015_test_copies.sql.

create table if not exists lead_email_options (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  language text not null check (language in ('en', 'te', 'mr', 'hi')),
  number int not null check (number in (1, 2)),
  subject text not null,
  body text not null,
  english text,                           -- what it says in English. Empty for an English one
  note text,                              -- what a person asked for, when it was written again
  created_at timestamptz not null default now(),
  unique (business_id, language, number)
);

alter table lead_email_options enable row level security;
revoke all on lead_email_options from anon, authenticated;
grant all on lead_email_options to service_role;
