-- Two columns, one fix and the table access that the app needs on top of 001_init.sql.
-- Run once in the Supabase SQL editor, after 001_init.sql.

-- Step 22: a tester chooses the language of the message they receive.
alter table businesses add column language text
  check (language in ('en', 'te', 'mr', 'hi'));

-- Step 16: only a government or DISCOM list may pass the official_list check.
alter table data_sources add column is_official boolean not null default false;

-- Fix: "desc" puts nulls first, so businesses without a GSTIN were listed before the exact
-- GSTIN match and could push it past the limit of 5. Only the "order by" is different.
create or replace function find_duplicates(
  p_name text, p_district text, p_pincode text, p_gstin text, p_phone text
) returns table (business_id uuid, reason text, score real)
language sql stable as $$
  select b.id,
    case
      when p_gstin is not null and b.gstin = p_gstin then 'same_gstin'
      when p_phone is not null and b.phone = p_phone then 'same_phone'
      else 'similar_name'
    end,
    similarity(b.name_normalized, p_name)
  from businesses b
  where b.merged_into is null and not b.is_test
    and (
      (p_gstin is not null and b.gstin = p_gstin)
      or (p_phone is not null and b.phone = p_phone)
      or (similarity(b.name_normalized, p_name) >= 0.45
          and (b.pincode = p_pincode or b.district = p_district))
    )
  order by coalesce(b.gstin = p_gstin, false) desc,
           coalesce(b.phone = p_phone, false) desc,
           3 desc
  limit 5;
$$;

-- Supabase no longer gives its API roles access to new tables by itself.
-- Only the backend's role gets access. The public roles (anon, authenticated) get none.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on function find_duplicates(text, text, text, text, text) to service_role;
grant execute on function merge_businesses(uuid, uuid, text) to service_role;
revoke all on all tables in schema public from anon, authenticated;
