-- One text column for everything a source says that has no column of its own. One fact on each line.
-- Run once in the Supabase SQL editor, after 002_additions.sql and before starting the new backend.

alter table businesses add column if not exists metadata text not null default '';
alter table members add column if not exists metadata text not null default '';

-- The same function as in 001_init.sql. Only "metadata" is new: it joins both texts,
-- and keeps the values of the dropped record that the kept one already had differently.
create or replace function merge_businesses(p_keep uuid, p_drop uuid, p_actor text)
returns void language plpgsql as $$
declare k businesses; d businesses; v_sources uuid[]; v_members uuid[];
begin
  if p_keep = p_drop then raise exception 'SAME_BUSINESS'; end if;
  perform 1 from businesses where id in (p_keep, p_drop) order by id for update;
  select * into k from businesses where id = p_keep and merged_into is null;
  if not found then raise exception 'KEEP_NOT_FOUND'; end if;
  select * into d from businesses where id = p_drop and merged_into is null;
  if not found then raise exception 'DROP_NOT_FOUND'; end if;
  if k.is_test <> d.is_test then raise exception 'CANNOT_MIX_TEST_AND_REAL'; end if;

  update businesses set merged_into = p_keep, updated_at = now() where id = p_drop;

  with moved as (
    update business_sources s set business_id = p_keep
    where s.business_id = p_drop and not exists (
      select 1 from business_sources x
      where x.business_id = p_keep and x.source_url = s.source_url)
    returning s.id)
  select coalesce(array_agg(id), '{}') into v_sources from moved;

  update checks set business_id = p_keep where business_id = p_drop;
  insert into run_leads select run_id, p_keep from run_leads
    where business_id = p_drop on conflict do nothing;
  delete from run_leads where business_id = p_drop;

  with moved as (
    update campaign_members m set business_id = p_keep
    where m.business_id = p_drop and not exists (
      select 1 from campaign_members x
      where x.business_id = p_keep and x.campaign_id = m.campaign_id)
    returning m.id)
  select coalesce(array_agg(id), '{}') into v_members from moved;
  update campaign_members set status = 'held', hold_reason = 'merged duplicate'
    where business_id = p_drop and status = 'pending';

  update businesses set
    gstin = coalesce(k.gstin, d.gstin),
    phone = coalesce(k.phone, d.phone),
    email = coalesce(k.email, d.email),
    website = coalesce(k.website, d.website),
    address = coalesce(k.address, d.address),
    district = coalesce(k.district, d.district),
    state = coalesce(k.state, d.state),
    registered_state = coalesce(k.registered_state, d.registered_state),
    pincode = coalesce(k.pincode, d.pincode),
    google_place_id = coalesce(k.google_place_id, d.google_place_id),
    services = array(select distinct unnest(k.services || d.services)),
    metadata = (
      select coalesce(string_agg(line, E'\n' order by place), '') from (
        select line, min(n) as place
        from unnest(string_to_array(concat_ws(E'\n', k.metadata, d.metadata,
          case when lower(k.name) <> lower(d.name) then 'Other name: ' || d.name end,
          case when k.gstin <> d.gstin then 'Other GSTIN: ' || d.gstin end,
          case when k.phone <> d.phone then 'Other phone: ' || d.phone end,
          case when k.email <> d.email then 'Other email: ' || d.email end,
          case when k.website <> d.website then 'Other website: ' || d.website end,
          case when lower(k.address) <> lower(d.address)
            then 'Other address: ' || regexp_replace(d.address, '\s+', ' ', 'g') end,
          case when k.pincode <> d.pincode then 'Other PIN code: ' || d.pincode end
        ), E'\n')) with ordinality as t(line, n)
        where line <> '' group by line) lines),
    opted_out_at = coalesce(k.opted_out_at, d.opted_out_at),
    needs_review = k.needs_review or d.needs_review
      or (k.gstin <> d.gstin) is true or (k.phone <> d.phone) is true
      or (k.pincode <> d.pincode) is true,
    review_reasons = array(select distinct unnest(
      k.review_reasons || d.review_reasons
      || case when (k.gstin <> d.gstin) is true then array['gstin conflict'] else '{}' end
      || case when (k.phone <> d.phone) is true then array['phone conflict'] else '{}' end
      || case when (k.pincode <> d.pincode) is true then array['pincode conflict'] else '{}' end)),
    updated_at = now()
  where id = p_keep;

  update duplicate_candidates set status = 'merged'
    where business_a = least(p_keep, p_drop) and business_b = greatest(p_keep, p_drop);
  insert into audit_log (actor, action, entity, entity_id, detail)
  values (p_actor, 'merge', 'business', p_keep, jsonb_build_object(
    'dropped', p_drop, 'moved_sources', v_sources,
    'moved_members', v_members, 'before', to_jsonb(k)));
end $$;
