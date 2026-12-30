-- One dataset can have several sources: a web address and any number of uploaded files.
-- "url" stays the first source. The others are here.
-- Run once in the Supabase SQL editor, after 003_metadata.sql.

alter table data_sources add column if not exists file_urls text[] not null default '{}';
