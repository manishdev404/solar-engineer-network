-- Where a lead stands after its data is complete: email sent, then closed successfully or declined.
-- "Incomplete", "data extracted" and "ready" are worked out from the data, so they are not stored.
-- Run once in the Supabase SQL editor, after 004_dataset_files.sql.

alter table businesses add column if not exists emailed_at timestamptz;
alter table businesses add column if not exists closed_as text check (closed_as in ('success', 'declined'));
alter table businesses add column if not exists closed_at timestamptz;

-- When two records of one business are merged, the kept one must not be emailed or opened a second time.
create or replace function keep_lead_stage() returns trigger
language plpgsql as $$
begin
  update businesses set
    emailed_at = coalesce(emailed_at, new.emailed_at),
    closed_at = case when closed_as is null then new.closed_at else closed_at end,
    closed_as = coalesce(closed_as, new.closed_as)
  where id = new.merged_into;
  return null;
end $$;

drop trigger if exists businesses_keep_stage on businesses;
create trigger businesses_keep_stage after update of merged_into on businesses
  for each row when (new.merged_into is not null and (new.emailed_at is not null or new.closed_as is not null))
  execute function keep_lead_stage();
