-- PINTUKU HUMAS — external account review governance.
-- Source-only migration. Do not apply to hosted Supabase without explicit approval.

create table if not exists humas.external_profile_review_events (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null,
  reviewer_user_id uuid not null,
  reviewer_role text not null check (reviewer_role in ('staff_humas','vice_principal_humas','principal')),
  decision text not null check (decision in ('approved','rejected')),
  note text,
  decided_at timestamptz not null default now()
);

create index if not exists external_profile_review_events_target_idx
  on humas.external_profile_review_events(target_user_id, decided_at desc);
create index if not exists external_profile_review_events_reviewer_idx
  on humas.external_profile_review_events(reviewer_user_id, decided_at desc);

alter table humas.external_profile_review_events enable row level security;
revoke all on table humas.external_profile_review_events from public, anon, authenticated, service_role;
grant select, insert on table humas.external_profile_review_events to service_role;

create or replace function humas.external_profile_review_events_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception using errcode = '55000', message = 'external_profile_review_events_are_append_only';
end;
$$;

drop trigger if exists external_profile_review_events_append_only
  on humas.external_profile_review_events;
create trigger external_profile_review_events_append_only
before update or delete on humas.external_profile_review_events
for each row execute function humas.external_profile_review_events_append_only();

revoke all on function humas.external_profile_review_events_append_only() from public, anon, authenticated;
grant execute on function humas.external_profile_review_events_append_only() to service_role;

create or replace function humas.external_profile_review_queue(p_reviewer_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
begin
  if p_reviewer_user_id is null or not exists (
    select 1 from humas.user_roles ur
    where ur.user_id = p_reviewer_user_id
      and ur.role_code in ('staff_humas','vice_principal_humas','principal')
      and ur.is_active = true and ur.revoked_at is null
  ) then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'user_id', ep.user_id,
    'account_type', ep.account_type,
    'full_name', ep.full_name,
    'phone', ep.phone,
    'school_relationship', ep.school_relationship,
    'graduation_year', ep.graduation_year,
    'organization_name', ep.organization_name,
    'organization_role', ep.organization_role,
    'city', ep.city,
    'province', ep.province,
    'purpose', ep.purpose,
    'created_at', ep.created_at
  ) order by ep.created_at asc), '[]'::jsonb)
  into v_rows
  from humas.external_profiles ep
  where ep.access_status = 'pending_review'
    and ep.user_id <> p_reviewer_user_id;

  return jsonb_build_object('profiles', v_rows);
end;
$$;

create or replace function humas.external_profile_review(
  p_reviewer_user_id uuid,
  p_target_user_id uuid,
  p_decision text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_profile humas.external_profiles%rowtype;
  v_note text;
begin
  if p_reviewer_user_id is null or p_target_user_id is null
     or p_decision is null or p_decision not in ('approve','reject') then
    raise exception using errcode = '22023', message = 'invalid_review_request';
  end if;
  if p_reviewer_user_id = p_target_user_id then
    raise exception using errcode = '42501', message = 'self_review_forbidden';
  end if;

  select ur.role_code into v_role
  from humas.user_roles ur
  where ur.user_id = p_reviewer_user_id
    and ur.role_code in ('staff_humas','vice_principal_humas','principal')
    and ur.is_active = true and ur.revoked_at is null
  order by case ur.role_code
    when 'principal' then 1
    when 'vice_principal_humas' then 2
    else 3
  end
  limit 1;

  if v_role is null then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;

  v_note := nullif(pg_catalog.btrim(coalesce(p_note,'')), '');
  if pg_catalog.length(coalesce(v_note,'')) > 1000 then
    raise exception using errcode = '22023', message = 'review_note_too_long';
  end if;

  select * into v_profile
  from humas.external_profiles
  where user_id = p_target_user_id
    and access_status = 'pending_review'
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'pending_profile_not_found';
  end if;

  update humas.external_profiles
  set access_status = case when p_decision = 'approve' then 'approved' else 'rejected' end,
      reviewed_at = now(),
      reviewed_by = p_reviewer_user_id,
      review_note = v_note,
      updated_at = now()
  where user_id = p_target_user_id;

  insert into humas.external_profile_review_events(
    target_user_id, reviewer_user_id, reviewer_role, decision, note
  ) values (
    p_target_user_id, p_reviewer_user_id, v_role,
    case when p_decision = 'approve' then 'approved' else 'rejected' end,
    v_note
  );

  return jsonb_build_object(
    'user_id', p_target_user_id,
    'access_status', case when p_decision = 'approve' then 'approved' else 'rejected' end,
    'reviewed_at', now(),
    'reviewer_role', v_role
  );
end;
$$;

revoke all on function humas.external_profile_review_queue(uuid) from public, anon, authenticated;
revoke all on function humas.external_profile_review(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function humas.external_profile_review_queue(uuid) to service_role;
grant execute on function humas.external_profile_review(uuid,uuid,text,text) to service_role;

comment on table humas.external_profile_review_events is
  'Append-only audit ledger for external account access decisions. Reviewer identity is derived from Supabase Auth by the server.';
