-- The test copy of a real company. Every email about that company goes to our own test inbox, and its answers stay on the copy.
-- Run once in the Supabase SQL editor, after 014_campaign_flow.sql.
-- The triggers that refuse a message to a real company stay as they are.

-- A real company has one copy at most, so its whole conversation stays in one place.
alter table businesses add column if not exists copy_of uuid unique references businesses(id) on delete cascade
  check (copy_of is null or is_test);
