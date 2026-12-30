-- Join links that a person shares, and lessons that make the prompts better.
-- Run once in the Supabase SQL editor, after 009_indexes.sql.

-- "shared": a person copied the message and passed it on. The app itself still sends nothing.
-- The guard_send trigger checks these too: only approved campaigns, only testers, never after an opt-out.
alter table messages drop constraint if exists messages_channel_check;
alter table messages add constraint messages_channel_check check (channel in ('email', 'whatsapp_preview', 'shared'));

-- One look at everything that happened since the last one.
create table if not exists learning_rounds (
  id uuid primary key default gen_random_uuid(),
  signature text not null,                -- of the campaign results, to see if they changed
  seen_until timestamptz not null,        -- failures and corrections after this are new
  input jsonb not null,                   -- the numbers that the AI was given
  summary text not null,
  added int not null default 0,
  retired int not null default 0,
  refused jsonb not null default '[]',    -- lessons that broke a rule, with the reason
  created_at timestamptz not null default now()
);
create index if not exists learning_rounds_newest on learning_rounds (created_at desc);

-- One sentence that is added to one kind of prompt.
create table if not exists lessons (
  id uuid primary key default gen_random_uuid(),
  round_id uuid references learning_rounds(id) on delete set null,
  area text not null check (area in ('plan', 'extract', 'evidence', 'campaign', 'email')),
  instruction text not null,
  because text not null,
  signal text not null,
  -- "retired": a later round found that it does not help. "off": a person switched it off.
  status text not null default 'active' check (status in ('active', 'retired', 'off')),
  status_reason text,
  created_at timestamptz not null default now()
);
create unique index if not exists lessons_once on lessons (area, lower(instruction));

alter table learning_rounds enable row level security;
alter table lessons enable row level security;
revoke all on learning_rounds, lessons from anon, authenticated;
grant all on learning_rounds, lessons to service_role;
