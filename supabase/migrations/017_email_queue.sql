-- The queue of emails that wait to be sent. Pressing Send only puts an email here, and the backend sends it in the background.
-- Run once in the Supabase SQL editor, after 016_email_options.sql.
-- The guard of lead_emails still runs when an email enters the queue, so nothing unapproved or for a real company gets in.

-- Empty: it was never in the queue, such as a draft, a reply, or an email from before.
alter table lead_emails add column if not exists delivery text check (delivery in ('queued', 'sending', 'sent', 'failed'));
alter table lead_emails add column if not exists delivery_tries int not null default 0;
-- Why the last try failed, in words for our team.
alter table lead_emails add column if not exists delivery_error text;
create index if not exists lead_emails_queue on lead_emails (sent_at) where delivery in ('queued', 'sending');
