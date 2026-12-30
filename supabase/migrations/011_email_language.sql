-- The language of every email, and an English version for the staff.
-- Run once in the Supabase SQL editor, after 010_learning.sql.

-- Ours is en, te, mr or hi. A reply can come in any language, so there is no fixed list.
alter table lead_emails add column if not exists language text;
-- What the text says in English. Empty when it is in English already.
alter table lead_emails add column if not exists english text;
-- What a person asked the AI to add to this email.
alter table lead_emails add column if not exists note text;
