-- Role-based profile & account settings.
--
--   1. Display names: clients can no longer write profiles.full_name directly.
--        * update_my_display_name()   owners, managers and people not yet in a business
--        * set_member_display_name()  owner -> managers/employees, manager -> employees in scope
--        * accept_invitation(token, full_name) lets an invitee choose the name while joining
--      Employees (active membership role 'employee') cannot rename themselves afterwards.
--      Administrative renames are written to audit_logs. Auth metadata is kept in sync.
--   2. Profile pictures: private bucket `avatars` (JPEG/PNG/WebP, 2 MB), one folder per user,
--      profiles.avatar_path set only through set_my_avatar(). Colleagues who may see the
--      profile may see the picture. Orphaned files are listed for the retention job.
--   3. Correction requests: employees ask for changes to restricted data; authorized owners
--      and managers review them.
--   4. Account deletion and export cover the new data.
--
-- Additive: no rows are deleted or rewritten, no ids change.

-- ===========================================================================
-- 1. Display names
-- ===========================================================================

-- Direct writes are limited to the language preference.
revoke update (full_name) on public.profiles from authenticated;

alter table public.profiles
  add column avatar_path text
    check (avatar_path is null
           or avatar_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$');
comment on column public.profiles.avatar_path is
  'Object name in the private `avatars` bucket (<user_id>/<uuid>.<ext>). Set only by set_my_avatar().';

-- Defence in depth: even if a column grant were added by mistake, a direct client write can
-- never change the name, email or picture. Trusted SECURITY DEFINER functions run as their
-- owner, not as `authenticated`.
create function private.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated'
     and (new.full_name is distinct from old.full_name
          or new.email is distinct from old.email
          or new.avatar_path is distinct from old.avatar_path) then
    raise exception 'this profile field cannot be changed directly' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_guard_update
  before update on public.profiles
  for each row execute function private.guard_profile_update();

-- Is the user's name locked? True while their active membership is an employee one.
create function private.is_name_locked(p_user_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.user_id = p_user_id and m.status = 'active' and m.role = 'employee'
  ) and not exists (
    select 1 from public.memberships m
    where m.user_id = p_user_id and m.status = 'active' and m.role in ('owner', 'manager')
  );
$$;

-- Trimmed, validated display name, or an exception.
create function private.clean_display_name(p_full_name text)
returns text
language plpgsql immutable
set search_path = ''
as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
begin
  if char_length(v_name) not between 1 and 200 or v_name ~ '[[:cntrl:]]' then
    raise exception 'invalid display name' using errcode = '22023';
  end if;
  return v_name;
end;
$$;

-- Writes the name to the profile and the auth metadata (profiles is the source of truth;
-- metadata is kept consistent for Supabase tooling). Internal: callers authorize first.
create function private.write_display_name(p_user_id uuid, p_full_name text)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old text;
begin
  select p.full_name into v_old from public.profiles p where p.id = p_user_id for update;
  if v_old is distinct from p_full_name then
    update public.profiles set full_name = p_full_name where id = p_user_id;
    update auth.users
       set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
                                || jsonb_build_object('full_name', p_full_name)
     where id = p_user_id;
  end if;
  return v_old;
end;
$$;

-- Self-service rename.
create function public.update_my_display_name(p_full_name text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if private.is_name_locked(v_uid) then
    raise exception 'your name can only be changed by your business' using errcode = '42501';
  end if;
  v_name := private.clean_display_name(p_full_name);
  perform private.write_display_name(v_uid, v_name);
end;
$$;

-- May the current user rename the member? Owners: managers and employees of their business.
-- Managers: employees in their location scope. Never owners, never oneself, never another
-- business, never inactive members.
create function private.can_rename_membership(p_membership_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships target
    join public.memberships me
      on me.business_id = target.business_id
     and me.user_id = (select auth.uid())
     and me.status = 'active'
    where target.id = p_membership_id
      and target.status = 'active'
      and target.user_id <> me.user_id
      and (
        (me.role = 'owner' and target.role in ('manager', 'employee'))
        or (
          me.role = 'manager'
          and target.role = 'employee'
          and (me.location_id is null or me.location_id = target.location_id)
        )
      )
  );
$$;

-- Applies an authorized administrative rename and records it in the audit log.
create function private.apply_member_display_name(p_membership_id uuid, p_full_name text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_member public.memberships%rowtype;
  v_old text;
begin
  select * into v_member from public.memberships m where m.id = p_membership_id;
  v_old := private.write_display_name(v_member.user_id, p_full_name);
  if v_old is distinct from p_full_name then
    insert into public.audit_logs
      (business_id, actor_id, action, table_name, record_id, old_data, new_data)
    values (
      v_member.business_id, (select auth.uid()), 'UPDATE', 'profiles', v_member.user_id::text,
      jsonb_build_object('full_name', v_old, 'membership_id', v_member.id),
      jsonb_build_object('full_name', p_full_name, 'membership_id', v_member.id)
    );
  end if;
end;
$$;

create function public.set_member_display_name(p_membership_id uuid, p_full_name text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if (select auth.uid()) is null or not private.can_rename_membership(p_membership_id) then
    raise exception 'not allowed to change this member' using errcode = '42501';
  end if;
  v_name := private.clean_display_name(p_full_name);
  perform private.apply_member_display_name(p_membership_id, v_name);
end;
$$;

-- accept_invitation gains an optional name: the invitee confirms or chooses it while
-- joining, before the employee name lock applies. Existing callers (token only) still work.
drop function public.accept_invitation(text);
create function public.accept_invitation(p_token text, p_full_name text default null)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_name text;
  v_invitation public.invitations%rowtype;
  v_membership public.memberships%rowtype;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select lower(u.email) into v_email
  from auth.users u
  where u.id = v_uid and u.email_confirmed_at is not null;

  select * into v_invitation
  from public.invitations i
  where i.token_hash = private.hash_invitation_token(coalesce(p_token, ''))
  for update;

  -- One generic message for every failure, so tokens cannot be probed.
  if not found
     or v_invitation.status <> 'pending'
     or v_invitation.expires_at <= now()
     or v_email is null
     or v_email <> v_invitation.email then
    raise exception 'invitation is invalid or has expired' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.memberships m
    where m.user_id = v_uid and m.status = 'active' and m.business_id <> v_invitation.business_id
  ) then
    raise exception 'this account already belongs to another business' using errcode = '23505';
  end if;

  select * into v_membership
  from public.memberships m
  where m.business_id = v_invitation.business_id and m.user_id = v_uid
  for update;

  if found and v_membership.status = 'active' then
    raise exception 'you are already a member of this business' using errcode = '23505';
  end if;

  -- Name chosen during registration / acceptance (validated before anything is written).
  if p_full_name is not null then
    v_name := private.clean_display_name(p_full_name);
    perform private.write_display_name(v_uid, v_name);
  end if;

  if v_membership.id is not null then
    update public.memberships
       set status = 'active', role = v_invitation.role, location_id = v_invitation.location_id
     where id = v_membership.id;
  else
    insert into public.memberships (business_id, user_id, location_id, role, status)
    values (v_invitation.business_id, v_uid, v_invitation.location_id, v_invitation.role, 'active')
    returning * into v_membership;
  end if;

  update public.invitations
     set status = 'accepted', accepted_by = v_uid, accepted_at = now()
   where id = v_invitation.id;

  return v_membership.id;
end;
$$;

-- ===========================================================================
-- 2. Profile pictures
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- '<caller id>/<uuid>.<jpg|png|webp>' and nothing else.
create function private.is_own_avatar_object(p_object_name text)
returns boolean
language sql stable
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and p_object_name ~ ('^' || (select auth.uid())::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$');
$$;

-- The picture's owner is visible to the caller (self, or a colleague per can_view_profile).
create function private.can_view_avatar_object(p_object_name text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_object_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f-]{36}\.(jpg|png|webp)$' then
    return false;
  end if;
  return private.can_view_profile(split_part(p_object_name, '/', 1)::uuid);
end;
$$;

create policy "avatars: users upload into their own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and private.is_own_avatar_object(name));

create policy "avatars: users delete from their own folder"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and private.is_own_avatar_object(name));

create policy "avatars: visible to self and colleagues"
  on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and private.can_view_avatar_object(name));
-- No UPDATE policy: a new picture is always a new object.

-- Points the caller's profile at an uploaded picture (or removes it with null). Returns the
-- previous object name so the app deletes the old file through the Storage API.
create function public.set_my_avatar(p_path text)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_old text;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_path is not null and (
       p_path !~ ('^' || v_uid::text || '/[0-9a-f-]{36}\.(jpg|png|webp)$')
       or not exists (
         select 1 from storage.objects o where o.bucket_id = 'avatars' and o.name = p_path
       )
     ) then
    raise exception 'invalid profile picture' using errcode = '22023';
  end if;

  select p.avatar_path into v_old from public.profiles p where p.id = v_uid for update;
  update public.profiles set avatar_path = p_path where id = v_uid;
  return v_old;
end;
$$;

-- Avatar files no profile points at (replaced, removed, or owner deleted), older than a day.
-- For the retention Edge Function (service role), which deletes them via the Storage API.
create function public.list_orphaned_avatars(p_limit integer default 500)
returns setof text
language sql stable security definer
set search_path = ''
as $$
  select o.name
  from storage.objects o
  where o.bucket_id = 'avatars'
    and o.created_at < now() - interval '1 day'
    and not exists (select 1 from public.profiles p where p.avatar_path = o.name)
  order by o.created_at
  limit least(greatest(coalesce(p_limit, 500), 1), 1000);
$$;

-- ===========================================================================
-- 3. Correction requests for restricted information
-- ===========================================================================
create type public.change_request_status as enum ('pending', 'approved', 'rejected', 'cancelled');

create table public.profile_change_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  membership_id uuid not null,
  field text not null check (field in (
    'full_name', 'phone', 'department', 'position', 'location', 'employment_type',
    'contract', 'start_date', 'other')),
  requested_value text not null check (char_length(btrim(requested_value)) between 1 and 500),
  reason text check (char_length(reason) <= 1000),
  status public.change_request_status not null default 'pending',
  requested_by uuid references public.profiles (id) on delete set null,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profile_change_requests_membership_fkey foreign key (business_id, membership_id)
    references public.memberships (business_id, id) on delete cascade,
  constraint profile_change_requests_reviewed check (
    (status in ('approved', 'rejected')) = (reviewed_at is not null))
);
comment on table public.profile_change_requests is
  'Requests by a member to correct information only owners/managers may change. Written only through RPCs.';

create index profile_change_requests_business_status_idx
  on public.profile_change_requests (business_id, status, created_at desc);
create index profile_change_requests_membership_idx
  on public.profile_change_requests (business_id, membership_id);
create index profile_change_requests_requested_by_idx on public.profile_change_requests (requested_by);
create index profile_change_requests_reviewed_by_idx on public.profile_change_requests (reviewed_by);

create trigger profile_change_requests_set_updated_at before update on public.profile_change_requests
  for each row execute function private.set_updated_at();
create trigger profile_change_requests_audit after insert or update or delete on public.profile_change_requests
  for each row execute function private.audit_row();

alter table public.profile_change_requests enable row level security;
grant select on public.profile_change_requests to authenticated;

create policy "profile_change_requests: own, or reviewers in scope"
  on public.profile_change_requests for select to authenticated
  using (private.is_own_membership(membership_id) or private.can_manage_membership(membership_id));

create function public.submit_change_request(
  p_field text,
  p_requested_value text,
  p_reason text default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_membership public.memberships%rowtype;
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into v_membership from public.memberships m
   where m.user_id = v_uid and m.status = 'active';
  if not found then
    raise exception 'not a member of a business' using errcode = '42501';
  end if;
  if (select count(*) from public.profile_change_requests r
      where r.membership_id = v_membership.id and r.status = 'pending') >= 5 then
    raise exception 'too many open change requests' using errcode = '23514';
  end if;

  insert into public.profile_change_requests
    (business_id, membership_id, field, requested_value, reason, requested_by)
  values (
    v_membership.business_id, v_membership.id, p_field, btrim(p_requested_value),
    nullif(btrim(coalesce(p_reason, '')), ''), v_uid
  )
  returning id into v_id;
  return v_id;
end;
$$;

create function public.cancel_change_request(p_request_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.profile_change_requests r
     set status = 'cancelled'
   where r.id = p_request_id
     and r.status = 'pending'
     and private.is_own_membership(r.membership_id);
  if not found then
    raise exception 'change request not found' using errcode = '42501';
  end if;
end;
$$;

-- Approve or reject. Approving a name request applies it (with the same rules as
-- set_member_display_name); other fields are changed by the reviewer in the team screens.
create function public.review_change_request(
  p_request_id uuid,
  p_approve boolean,
  p_note text default null
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_request public.profile_change_requests%rowtype;
begin
  select * into v_request from public.profile_change_requests r
   where r.id = p_request_id for update;
  if not found
     or private.is_own_membership(v_request.membership_id)
     or not private.can_manage_membership(v_request.membership_id) then
    raise exception 'not allowed to review this request' using errcode = '42501';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'this request was already handled' using errcode = '23514';
  end if;

  if p_approve and v_request.field = 'full_name' then
    if not private.can_rename_membership(v_request.membership_id) then
      raise exception 'not allowed to change this member' using errcode = '42501';
    end if;
    perform private.apply_member_display_name(
      v_request.membership_id, private.clean_display_name(v_request.requested_value));
  end if;

  update public.profile_change_requests
     set status = case when p_approve then 'approved' else 'rejected' end::public.change_request_status,
         reviewed_by = (select auth.uid()),
         reviewed_at = now(),
         review_note = nullif(btrim(coalesce(p_note, '')), '')
   where id = v_request.id;
end;
$$;

-- ===========================================================================
-- 4. Account deletion and export cover the new data
-- ===========================================================================
create or replace function public.delete_my_account()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_memberships text[];
  v_removed constant jsonb := '"[deleted]"'::jsonb;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  -- Never leave a business without an owner.
  if exists (
    select 1 from public.memberships m
    where m.user_id = v_uid and m.role = 'owner' and m.status = 'active'
      and not exists (
        select 1 from public.memberships o
        where o.business_id = m.business_id and o.role = 'owner' and o.status = 'active'
          and o.id <> m.id
      )
  ) then
    raise exception 'you are the only owner of a business; transfer ownership first'
      using errcode = '23514';
  end if;

  select lower(btrim(u.email)) into v_email from auth.users u where u.id = v_uid;
  select coalesce(array_agg(m.id::text), '{}') into v_memberships
    from public.memberships m where m.user_id = v_uid;

  perform set_config('meroday.deleting_account', v_uid::text, true);

  -- Keep the employer's schedule: the person's shifts become open shifts.
  update public.shifts s
     set membership_id = null
   where s.membership_id in (select m.id from public.memberships m where m.user_id = v_uid)
     and exists (
       select 1 from public.schedules sc
       where sc.id = s.schedule_id and sc.status <> 'archived'
     );

  -- Invitations still waiting for this person are pointless without an account.
  if v_email is not null then
    delete from public.invitations where email = v_email and status = 'pending';
  end if;

  -- Cascades: profile (incl. avatar reference), memberships, employee details, change
  -- requests, remaining shifts of archived schedules, notifications, preferences, push
  -- devices, auth sessions and refresh tokens (every device is signed out).
  -- Picture files are removed by the app first; leftovers are purged by the retention job.
  delete from auth.users where id = v_uid;

  -- Anonymise remaining invitation rows (accepted / revoked) addressed to this person.
  if v_email is not null then
    update public.invitations
       set email = 'deleted-' || id::text || '@deleted.invalid'
     where email = v_email;
  end if;

  -- The audit log keeps WHAT happened, not WHO it concerned.
  update public.audit_logs set actor_id = null where actor_id = v_uid;
  update public.audit_logs
     set old_data = case when old_data is null then null
                         else (old_data - 'phone' - 'employee_number') end,
         new_data = case when new_data is null then null
                         else (new_data - 'phone' - 'employee_number') end
   where table_name = 'employee_details' and record_id = any (v_memberships);
  update public.audit_logs
     set old_data = case when old_data is null then null else old_data - 'full_name' end,
         new_data = case when new_data is null then null else new_data - 'full_name' end
   where table_name = 'profiles' and record_id = v_uid::text;
  update public.audit_logs
     set old_data = case when old_data is null then null
                         else old_data - 'requested_value' - 'reason' - 'review_note' end,
         new_data = case when new_data is null then null
                         else new_data - 'requested_value' - 'reason' - 'review_note' end
   where table_name = 'profile_change_requests'
     and coalesce(new_data, old_data) ->> 'membership_id' = any (v_memberships);
  if v_email is not null then
    update public.audit_logs
       set old_data = case when old_data ->> 'email' = v_email
                           then jsonb_set(old_data, '{email}', v_removed) else old_data end,
           new_data = case when new_data ->> 'email' = v_email
                           then jsonb_set(new_data, '{email}', v_removed) else new_data end
     where table_name = 'invitations'
       and (old_data ->> 'email' = v_email or new_data ->> 'email' = v_email);
  end if;
end;
$$;

create or replace function public.export_my_data()
returns jsonb
language plpgsql stable security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'format_version', 2,
    'exported_at', now(),
    'account', (
      select jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'email', p.email,
        'preferred_locale', p.preferred_locale, 'avatar_path', p.avatar_path,
        'created_at', p.created_at)
      from public.profiles p where p.id = v_uid
    ),
    'memberships', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'business', b.name, 'role', m.role, 'location', l.name,
        'status', m.status, 'created_at', m.created_at) order by m.created_at)
      from public.memberships m
      join public.businesses b on b.id = m.business_id
      left join public.locations l on l.id = m.location_id
      where m.user_id = v_uid
    ), '[]'::jsonb),
    'employee_details', coalesce((
      select jsonb_agg(jsonb_build_object(
        'membership_id', d.membership_id, 'employee_number', d.employee_number,
        'phone', d.phone, 'employment_type', d.employment_type,
        'contracted_weekly_minutes', d.contracted_weekly_minutes,
        'start_date', d.start_date, 'end_date', d.end_date))
      from public.employee_details d
      join public.memberships m on m.id = d.membership_id and m.business_id = d.business_id
      where m.user_id = v_uid
    ), '[]'::jsonb),
    'change_requests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'field', r.field, 'requested_value', r.requested_value, 'reason', r.reason,
        'status', r.status, 'review_note', r.review_note, 'created_at', r.created_at,
        'reviewed_at', r.reviewed_at) order by r.created_at)
      from public.profile_change_requests r
      join public.memberships m on m.id = r.membership_id and m.business_id = r.business_id
      where m.user_id = v_uid
    ), '[]'::jsonb),
    'shifts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'status', s.status,
        'notes', s.notes,
        'breaks', coalesce((
          select jsonb_agg(jsonb_build_object(
            'starts_at', br.starts_at, 'ends_at', br.ends_at, 'is_paid', br.is_paid)
            order by br.starts_at)
          from public.shift_breaks br where br.shift_id = s.id
        ), '[]'::jsonb)) order by s.starts_at)
      from public.shifts s
      join public.memberships m on m.id = s.membership_id and m.business_id = s.business_id
      where m.user_id = v_uid
    ), '[]'::jsonb),
    'notifications', coalesce((
      select jsonb_agg(jsonb_build_object(
        'type', n.type, 'title', n.title, 'body', n.body,
        'created_at', n.created_at, 'read_at', n.read_at) order by n.created_at)
      from public.notifications n where n.recipient_id = v_uid
    ), '[]'::jsonb),
    'notification_preferences', (
      select to_jsonb(np) - 'user_id' from public.notification_preferences np
      where np.user_id = v_uid
    ),
    'push_devices', private.my_push_devices()
  );
end;
$$;

-- ===========================================================================
-- Privileges
-- ===========================================================================
revoke all on function
  private.guard_profile_update(),
  private.is_name_locked(uuid),
  private.clean_display_name(text),
  private.write_display_name(uuid, text),
  private.can_rename_membership(uuid),
  private.apply_member_display_name(uuid, text),
  private.is_own_avatar_object(text),
  private.can_view_avatar_object(text)
from public, anon;
-- Used inside storage policies, evaluated as the caller.
grant execute on function
  private.is_own_avatar_object(text),
  private.can_view_avatar_object(text)
to authenticated;

revoke all on function
  public.update_my_display_name(text),
  public.set_member_display_name(uuid, text),
  public.accept_invitation(text, text),
  public.set_my_avatar(text),
  public.submit_change_request(text, text, text),
  public.cancel_change_request(uuid),
  public.review_change_request(uuid, boolean, text),
  public.list_orphaned_avatars(integer)
from public, anon;
grant execute on function
  public.update_my_display_name(text),
  public.set_member_display_name(uuid, text),
  public.accept_invitation(text, text),
  public.set_my_avatar(text),
  public.submit_change_request(text, text, text),
  public.cancel_change_request(uuid),
  public.review_change_request(uuid, boolean, text)
to authenticated;
revoke execute on function public.list_orphaned_avatars(integer) from authenticated;
grant execute on function public.list_orphaned_avatars(integer) to service_role;
