-- Partners register with a private link, which updates the company we have. Every member can use the group chat.
-- Run once in the Supabase SQL editor, after 011_email_language.sql.

-- The token is the hidden ID in the link. It is not the ID of the company, so nobody can guess another company's link.
create table if not exists registrations (
  token uuid primary key default gen_random_uuid(),
  business_id uuid not null unique references businesses(id) on delete cascade,
  language text not null default 'en' check (language in ('en', 'te', 'mr', 'hi')),
  registered_at timestamptz,
  created_at timestamptz not null default now()
);

-- A member comes from a campaign, from a registration, or from both.
alter table members add column if not exists business_id uuid references businesses(id) on delete set null;
create unique index if not exists members_one_per_business on members (business_id);
-- Opens the group chat for one member.
alter table members add column if not exists chat_token uuid not null default gen_random_uuid();
create unique index if not exists members_chat_token on members (chat_token);

create table if not exists chat_messages (
  id bigint generated always as identity primary key,
  member_id uuid references members(id) on delete cascade,
  staff_id uuid,                          -- set when the team wrote it
  body text not null check (char_length(body) between 1 and 1000),
  hidden_at timestamptz,                  -- the team took it out of the chat
  created_at timestamptz not null default now(),
  constraint chat_messages_one_writer check ((member_id is null) <> (staff_id is null))
);
create index if not exists chat_messages_by_member on chat_messages (member_id, created_at);

-- Writes what a company says about itself over what we had, and makes it a member. All of it happens, or nothing.
-- The backend has checked and cleaned the values already.
create or replace function register_partner(p_token uuid, p_company jsonb, p_member jsonb, p_points jsonb)
returns uuid language plpgsql as $$
declare r registrations; b businesses; v_id uuid; v_member uuid; v_reasons text[];
begin
  select * into r from registrations where token = p_token for update;
  if not found then raise exception 'BAD_LINK'; end if;
  if r.registered_at is not null then raise exception 'ALREADY_REGISTERED'; end if;
  v_id := r.business_id;
  loop
    select * into b from businesses where id = v_id for update;
    exit when b.merged_into is null;
    v_id := b.merged_into;
  end loop;
  if not b.is_test then raise exception 'ONLY_TESTERS_CAN_REGISTER'; end if;
  if b.opted_out_at is not null then raise exception 'OPTED_OUT'; end if;

  -- The company itself has settled what the sources disagreed on. A possible duplicate still needs a person.
  v_reasons := array(select x from unnest(b.review_reasons) x where x not like '% conflict');
  update businesses set
    name = p_company->>'name', name_normalized = p_company->>'name_normalized', kind = p_company->>'kind',
    phone = p_company->>'phone', email = p_company->>'email', website = p_company->>'website', gstin = p_company->>'gstin',
    address = p_company->>'address', district = p_company->>'district', state = p_company->>'state', pincode = p_company->>'pincode',
    services = array(select jsonb_array_elements_text(p_company->'services')), metadata = p_company->>'metadata',
    review_reasons = v_reasons, needs_review = cardinality(v_reasons) > 0,
    closed_at = case when closed_as = 'success' then closed_at else now() end, closed_as = 'success',
    email_step = null, updated_at = now()
  where id = b.id;

  -- Somebody who joined with a campaign first stays the same member, with the same points.
  select m.id into v_member from members m left join campaign_members cm on cm.id = m.campaign_member_id
    where m.business_id = b.id or cm.business_id = b.id order by m.created_at limit 1;
  if v_member is null then
    insert into members (business_id, full_name, display_name, phone, district, skills, consent_text, consent_at)
    values (b.id, p_member->>'full_name', p_member->>'display_name', p_company->>'phone', p_company->>'district',
      array(select jsonb_array_elements_text(p_company->'services')), p_member->>'consent_text', now())
    returning id into v_member;
  else
    update members set business_id = b.id, full_name = p_member->>'full_name', display_name = p_member->>'display_name',
      phone = p_company->>'phone', district = p_company->>'district',
      skills = array(select jsonb_array_elements_text(p_company->'services')),
      consent_text = p_member->>'consent_text', consent_at = now()
    where id = v_member;
  end if;
  insert into point_events (member_id, reason, points)
  select v_member, p->>'reason', (p->>'points')::int from jsonb_array_elements(p_points) p
  where not exists (select 1 from point_events x where x.member_id = v_member and x.reason = p->>'reason');

  update registrations set registered_at = now() where token = p_token;
  insert into audit_log (actor, action, entity, entity_id, detail)
  values ('partner', 'register', 'business', b.id, jsonb_build_object('before', to_jsonb(b), 'after', p_company));
  return v_member;
end $$;

-- When two records are merged, the link and the member go to the one that stays, unless it has its own.
create or replace function keep_partner() returns trigger
language plpgsql as $$
begin
  update registrations set business_id = new.merged_into where business_id = new.id
    and not exists (select 1 from registrations where business_id = new.merged_into);
  update members set business_id = new.merged_into where business_id = new.id
    and not exists (select 1 from members where business_id = new.merged_into);
  return null;
end $$;
drop trigger if exists businesses_keep_partner on businesses;
create trigger businesses_keep_partner after update of merged_into on businesses
  for each row when (new.merged_into is not null) execute function keep_partner();

alter table registrations enable row level security;
alter table chat_messages enable row level security;
revoke all on registrations, chat_messages from anon, authenticated;
grant all on registrations, chat_messages to service_role;
revoke execute on function register_partner(uuid, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function register_partner(uuid, jsonb, jsonb, jsonb) to service_role;
