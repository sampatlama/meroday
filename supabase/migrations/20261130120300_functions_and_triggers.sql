-- Authorization helpers, data-integrity triggers, audit logging and RPC functions.
--
-- The helpers are SECURITY DEFINER so RLS policies can consult `memberships` without
-- recursive policy evaluation. They only ever answer questions about the CURRENT user
-- (auth.uid()), so exposing their results leaks nothing about other users.

-- ===========================================================================
-- Authorization helpers (private schema, not exposed through the API)
-- ===========================================================================

-- Active member of the business (any role)?
create function private.is_member(p_business_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.business_id = p_business_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

-- Active member with one of the given roles?
create function private.has_role(p_business_id uuid, p_roles public.membership_role[])
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.business_id = p_business_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = any (p_roles)
  );
$$;

create function private.is_owner(p_business_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.has_role(p_business_id, array['owner']::public.membership_role[]);
$$;

-- Owner, or a manager whose scope includes the location
-- (manager with location_id null = all locations of the business).
create function private.can_manage_location(p_business_id uuid, p_location_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.business_id = p_business_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and (
        m.role = 'owner'
        or (m.role = 'manager' and (m.location_id is null or m.location_id = p_location_id))
      )
  );
$$;

-- Can the current user manage the given (target) membership's employee data?
-- Owners: any membership in their business. Managers: employees in their location scope.
create function private.can_manage_membership(p_membership_id uuid)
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
      and (
        me.role = 'owner'
        or (
          me.role = 'manager'
          and target.role = 'employee'
          and (me.location_id is null or me.location_id = target.location_id)
        )
      )
  );
$$;

-- Is the membership the current user's own?
create function private.is_own_membership(p_membership_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.id = p_membership_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

-- Has the schedule been released to employees (published or archived)?
create function private.schedule_is_released(p_schedule_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.schedules s
    where s.id = p_schedule_id and s.status in ('published', 'archived')
  );
$$;

-- Can the current user manage the shift (and therefore its breaks)?
create function private.can_manage_shift(p_shift_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shifts s
    where s.id = p_shift_id
      and private.can_manage_location(s.business_id, s.location_id)
  );
$$;

-- Can the current user see the profile of `p_user_id`?
-- Self; owners/managers see everyone in their businesses; employees see the owners
-- and managers of their businesses (to know who published a schedule).
create function private.can_view_profile(p_user_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_user_id = (select auth.uid())
    or exists (
      select 1
      from public.memberships me
      join public.memberships them on them.business_id = me.business_id
      where me.user_id = (select auth.uid())
        and me.status = 'active'
        and them.user_id = p_user_id
        and (me.role in ('owner', 'manager') or them.role in ('owner', 'manager'))
    );
$$;

-- Can the current user create/see/revoke an invitation with these attributes?
-- Owners: any (manager or employee) invitation. Managers: employee invitations to a
-- location in their scope. Employees: never.
create function private.can_manage_invitation(
  p_business_id uuid,
  p_role public.membership_role,
  p_location_id uuid
)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_owner(p_business_id)
    or (
      p_role = 'employee'
      and p_location_id is not null
      and private.has_role(p_business_id, array['manager']::public.membership_role[])
      and private.can_manage_location(p_business_id, p_location_id)
    );
$$;

-- Storage: object names are '<business_id>/<location_id>/<file>'.
create function private.can_manage_roster_object(p_object_name text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_parts text[] := storage.foldername(p_object_name);
  v_uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if coalesce(array_length(v_parts, 1), 0) < 2
     or v_parts[1] !~ v_uuid_pattern
     or v_parts[2] !~ v_uuid_pattern
     or p_object_name ~ '\.\.' then
    return false;
  end if;
  return private.can_manage_location(v_parts[1]::uuid, v_parts[2]::uuid);
end;
$$;

-- Local timezone of a location (location override, else business timezone).
create function private.location_timezone(p_location_id uuid)
returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce(l.timezone, b.timezone)
  from public.locations l
  join public.businesses b on b.id = l.business_id
  where l.id = p_location_id;
$$;

revoke all on all functions in schema private from public, anon;
-- is_valid_timezone runs inside CHECK constraints and is_end_user_request inside
-- invoker triggers, so clients need EXECUTE on them as well.
grant execute on function
  private.is_valid_timezone(text),
  private.is_end_user_request(),
  private.is_member(uuid),
  private.has_role(uuid, public.membership_role[]),
  private.is_owner(uuid),
  private.can_manage_location(uuid, uuid),
  private.can_manage_membership(uuid),
  private.is_own_membership(uuid),
  private.schedule_is_released(uuid),
  private.can_manage_shift(uuid),
  private.can_view_profile(uuid),
  private.can_manage_invitation(uuid, public.membership_role, uuid),
  private.can_manage_roster_object(text)
to authenticated;

-- ===========================================================================
-- Profiles: created from auth.users
-- ===========================================================================
create function private.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_locale text := new.raw_user_meta_data ->> 'preferred_locale';
begin
  insert into public.profiles (id, email, full_name, preferred_locale)
  values (
    new.id,
    lower(new.email),
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 200),
    case when v_locale in ('de', 'en') then v_locale else 'de' end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.handle_user_email_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.profiles set email = lower(new.email) where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.handle_user_email_change();

-- ===========================================================================
-- Memberships: role-escalation and last-owner guards
-- ===========================================================================
create function private.guard_membership_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.business_id <> old.business_id or new.user_id <> old.user_id then
    raise exception 'business_id and user_id of a membership cannot change'
      using errcode = '42501';
  end if;

  -- Users can never change their own role directly (no self-promotion, no accidental
  -- self-demotion). `current_user = 'authenticated'` means a direct client write; trusted
  -- SECURITY DEFINER functions such as accept_invitation run as the function owner.
  if current_user = 'authenticated'
     and old.user_id = (select auth.uid())
     and new.role <> old.role then
    raise exception 'you cannot change your own role' using errcode = '42501';
  end if;

  -- A business must always keep at least one active owner.
  if old.role = 'owner' and old.status = 'active'
     and (new.role <> 'owner' or new.status <> 'active')
     and not exists (
       select 1 from public.memberships m
       where m.business_id = old.business_id
         and m.id <> old.id
         and m.role = 'owner'
         and m.status = 'active'
     ) then
    raise exception 'a business must keep at least one active owner' using errcode = '23514';
  end if;

  if new.role = 'owner' then
    new.location_id := null;
  end if;
  return new;
end;
$$;

create trigger memberships_guard_update
  before update on public.memberships
  for each row execute function private.guard_membership_update();

-- ===========================================================================
-- Schedules: status transitions and publish metadata
-- ===========================================================================
create function private.guard_schedule_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if private.is_end_user_request() then
      if new.status <> 'draft' then
        raise exception 'schedules must be created as drafts' using errcode = '23514';
      end if;
      new.created_by := (select auth.uid());
      new.published_at := null;
      new.published_by := null;
    end if;
    return new;
  end if;

  -- UPDATE
  if new.business_id <> old.business_id
     or new.location_id <> old.location_id
     or new.week_start <> old.week_start then
    raise exception 'business, location and week of a schedule cannot change'
      using errcode = '23514';
  end if;

  if new.status <> old.status then
    if not (
      (old.status = 'draft' and new.status in ('published', 'archived'))
      or (old.status = 'published' and new.status = 'archived')
    ) then
      raise exception 'invalid schedule status change from % to %', old.status, new.status
        using errcode = '23514';
    end if;
  end if;

  if private.is_end_user_request() then
    new.created_by := old.created_by;
    if old.status = 'draft' and new.status = 'published' then
      new.published_at := now();
      new.published_by := (select auth.uid());
    else
      new.published_at := old.published_at;
      new.published_by := old.published_by;
    end if;
  elsif old.status = 'draft' and new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;

  return new;
end;
$$;

create trigger schedules_guard_write
  before insert or update on public.schedules
  for each row execute function private.guard_schedule_write();

-- Notify every employee with a shift in the schedule when it is published.
create function private.notify_schedule_published()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.notifications (business_id, recipient_id, type, title, body, data)
  select distinct on (m.user_id)
    new.business_id,
    m.user_id,
    'schedule_published',
    case p.preferred_locale when 'de' then 'Dienstplan veröffentlicht' else 'Schedule published' end,
    case p.preferred_locale
      when 'de' then 'Dein Dienstplan für die Woche ab ' || to_char(new.week_start, 'DD.MM.YYYY') || ' ist verfügbar.'
      else 'Your schedule for the week of ' || to_char(new.week_start, 'YYYY-MM-DD') || ' is available.'
    end,
    jsonb_build_object(
      'schedule_id', new.id,
      'location_id', new.location_id,
      'week_start', new.week_start
    )
  from public.shifts s
  join public.memberships m on m.id = s.membership_id and m.status = 'active'
  join public.profiles p on p.id = m.user_id
  where s.schedule_id = new.id
    and s.status = 'scheduled';
  return null;
end;
$$;

create trigger schedules_notify_published
  after update of status on public.schedules
  for each row
  when (old.status = 'draft' and new.status = 'published')
  execute function private.notify_schedule_published();

-- ===========================================================================
-- Shifts and breaks: week membership, archived schedules, active employees
-- ===========================================================================
create function private.validate_shift()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_schedule public.schedules%rowtype;
  v_local_date date;
begin
  if tg_op = 'DELETE' then
    select * into v_schedule from public.schedules where id = old.schedule_id;
    if found and v_schedule.status = 'archived' then
      raise exception 'shifts of an archived schedule cannot be changed' using errcode = '23514';
    end if;
    return old;
  end if;

  select * into v_schedule from public.schedules where id = new.schedule_id;
  if not found then
    -- The foreign key reports the real error.
    return new;
  end if;

  if v_schedule.status = 'archived' then
    raise exception 'shifts of an archived schedule cannot be changed' using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' and new.schedule_id <> old.schedule_id then
    raise exception 'a shift cannot be moved to another schedule' using errcode = '23514';
  end if;

  -- The shift must START within the schedule week (local time). It may end the next day.
  v_local_date := (new.starts_at at time zone private.location_timezone(new.location_id))::date;
  if v_local_date < v_schedule.week_start or v_local_date > v_schedule.week_start + 6 then
    raise exception 'shift must start within the schedule week % to %',
      v_schedule.week_start, v_schedule.week_start + 6
      using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.memberships m
    where m.id = new.membership_id and m.status = 'active'
  ) then
    raise exception 'shifts can only be assigned to active members' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' and private.is_end_user_request() then
    new.created_by := (select auth.uid());
  elsif tg_op = 'UPDATE' then
    new.created_by := old.created_by;
  end if;

  return new;
end;
$$;

create trigger shifts_validate
  before insert or update or delete on public.shifts
  for each row execute function private.validate_shift();

create function private.validate_shift_break()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_shift public.shifts%rowtype;
  v_status public.schedule_status;
  v_shift_id uuid := case when tg_op = 'DELETE' then old.shift_id else new.shift_id end;
begin
  select * into v_shift from public.shifts where id = v_shift_id;
  if not found then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  select status into v_status from public.schedules where id = v_shift.schedule_id;
  if v_status = 'archived' then
    raise exception 'breaks of an archived schedule cannot be changed' using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  if tg_op = 'UPDATE' and new.shift_id <> old.shift_id then
    raise exception 'a break cannot be moved to another shift' using errcode = '23514';
  end if;

  if new.starts_at < v_shift.starts_at or new.ends_at > v_shift.ends_at then
    raise exception 'break must lie within its shift' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger shift_breaks_validate
  before insert or update or delete on public.shift_breaks
  for each row execute function private.validate_shift_break();

-- Shortening a shift must not leave breaks outside it.
create function private.check_breaks_within_shift()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.shift_breaks b
    where b.shift_id = new.id
      and (b.starts_at < new.starts_at or b.ends_at > new.ends_at)
  ) then
    raise exception 'shift times would leave a break outside the shift' using errcode = '23514';
  end if;
  return null;
end;
$$;

create trigger shifts_check_breaks
  after update of starts_at, ends_at on public.shifts
  for each row execute function private.check_breaks_within_shift();

-- ===========================================================================
-- Audit log
-- ===========================================================================
create function private.audit_row()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) - 'token_hash' end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) - 'token_hash' end;
  v_row jsonb := coalesce(v_new, v_old);
begin
  if tg_op = 'UPDATE' and v_old = v_new then
    return null;
  end if;

  insert into public.audit_logs (business_id, actor_id, action, table_name, record_id, old_data, new_data)
  values (
    case when tg_table_name = 'businesses' then (v_row ->> 'id')::uuid
         else (v_row ->> 'business_id')::uuid end,
    (select auth.uid()),
    tg_op,
    tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'membership_id'),
    v_old,
    v_new
  );
  return null;
end;
$$;

create trigger businesses_audit after insert or update or delete on public.businesses
  for each row execute function private.audit_row();
create trigger locations_audit after insert or update or delete on public.locations
  for each row execute function private.audit_row();
create trigger memberships_audit after insert or update or delete on public.memberships
  for each row execute function private.audit_row();
create trigger employee_details_audit after insert or update or delete on public.employee_details
  for each row execute function private.audit_row();
create trigger departments_audit after insert or update or delete on public.departments
  for each row execute function private.audit_row();
create trigger positions_audit after insert or update or delete on public.positions
  for each row execute function private.audit_row();
create trigger invitations_audit after insert or update or delete on public.invitations
  for each row execute function private.audit_row();
create trigger schedules_audit after insert or update or delete on public.schedules
  for each row execute function private.audit_row();
create trigger shifts_audit after insert or update or delete on public.shifts
  for each row execute function private.audit_row();
create trigger shift_breaks_audit after insert or update or delete on public.shift_breaks
  for each row execute function private.audit_row();
create trigger pdf_imports_audit after insert or update or delete on public.pdf_imports
  for each row execute function private.audit_row();

-- ===========================================================================
-- RPC: create a business (atomically makes the caller its owner)
-- ===========================================================================
create function public.create_business(
  p_name text,
  p_country_code text default 'AT',
  p_timezone text default 'Europe/Vienna'
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_business_id uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  insert into public.businesses (name, country_code, timezone, created_by)
  values (btrim(p_name), upper(p_country_code), p_timezone, v_uid)
  returning id into v_business_id;

  insert into public.memberships (business_id, user_id, role, status)
  values (v_business_id, v_uid, 'owner', 'active');

  return v_business_id;
end;
$$;

-- ===========================================================================
-- RPC: invitations
-- ===========================================================================
create function private.hash_invitation_token(p_token text)
returns text
language sql immutable
set search_path = ''
as $$
  select encode(extensions.digest(convert_to(p_token, 'UTF8'), 'sha256'), 'hex');
$$;

-- Creates an invitation and returns the raw token ONCE. Deliver it to the invitee
-- (e.g. by email from an Edge Function); only its hash is stored.
create function public.create_invitation(
  p_business_id uuid,
  p_email text,
  p_role public.membership_role,
  p_location_id uuid default null
)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower(btrim(p_email));
  v_token text;
  v_id uuid;
  v_expires timestamptz;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_role = 'owner' then
    raise exception 'owners cannot be invited; promote an existing member instead'
      using errcode = '42501';
  end if;
  if not private.can_manage_invitation(p_business_id, p_role, p_location_id) then
    raise exception 'not allowed to create this invitation' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.memberships m
    join public.profiles p on p.id = m.user_id
    where m.business_id = p_business_id and m.status = 'active' and p.email = v_email
  ) then
    raise exception 'this person is already an active member' using errcode = '23505';
  end if;

  -- Expired pending invitations would block the unique index; revoke them first.
  update public.invitations i
     set status = 'revoked', revoked_at = now()
   where i.business_id = p_business_id
     and i.email = v_email
     and i.status = 'pending'
     and i.expires_at <= now();

  v_token := encode(extensions.gen_random_bytes(32), 'hex');

  insert into public.invitations (business_id, location_id, email, role, token_hash, invited_by)
  values (p_business_id, p_location_id, v_email, p_role, private.hash_invitation_token(v_token), v_uid)
  returning id, invitations.expires_at into v_id, v_expires;

  return query select v_id, v_token, v_expires;
end;
$$;

-- Accepts an invitation for the signed-in user. Requires the token AND that the user's
-- confirmed email matches the invited email. Returns the membership id.
create function public.accept_invitation(p_token text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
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

  select * into v_membership
  from public.memberships m
  where m.business_id = v_invitation.business_id and m.user_id = v_uid
  for update;

  if found and v_membership.status = 'active' then
    raise exception 'you are already a member of this business' using errcode = '23505';
  elsif found then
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

create function public.revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_invitation public.invitations%rowtype;
begin
  select * into v_invitation from public.invitations where id = p_invitation_id for update;
  if not found
     or not private.can_manage_invitation(v_invitation.business_id, v_invitation.role, v_invitation.location_id) then
    raise exception 'invitation not found' using errcode = '42501';
  end if;
  if v_invitation.status <> 'pending' then
    raise exception 'only pending invitations can be revoked' using errcode = '23514';
  end if;
  update public.invitations set status = 'revoked', revoked_at = now() where id = p_invitation_id;
end;
$$;

revoke all on function
  public.create_business(text, text, text),
  public.create_invitation(uuid, text, public.membership_role, uuid),
  public.accept_invitation(text),
  public.revoke_invitation(uuid)
from public, anon;
grant execute on function
  public.create_business(text, text, text),
  public.create_invitation(uuid, text, public.membership_role, uuid),
  public.accept_invitation(text),
  public.revoke_invitation(uuid)
to authenticated;
