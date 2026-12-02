-- Account deletion and personal data export (GDPR Art. 15, 17, 20; Apple 5.1.1(v), Google Play).
--
-- delete_my_account():
--   * refuses while the caller is the only active owner of a business (ownership must be
--     transferred first; closing a whole business also needs its stored PDFs removed through
--     the Storage API, which SQL cannot do safely, so that stays a manual request);
--   * turns the caller's shifts into OPEN shifts (the employer's schedule stays intact);
--   * deletes the auth user, which cascades to profile, memberships, employee details,
--     notifications, preferences, push devices and sessions;
--   * anonymises what is left behind: audit-log actor and personal values, and invitation
--     emails.
-- export_my_data(): everything the caller may read about themselves, as JSON (RLS applies).

-- ---------------------------------------------------------------------------
-- Shifts of archived schedules cannot be edited, so they cannot be unassigned; they are
-- deleted by the membership cascade. Allow exactly that, and only while delete_my_account()
-- is running (transaction-local setting that only that function sets).
-- ---------------------------------------------------------------------------
create or replace function private.validate_shift()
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
    if found and v_schedule.status = 'archived'
       and coalesce(current_setting('meroday.deleting_account', true), '') = '' then
      raise exception 'shifts of an archived schedule cannot be changed' using errcode = '23514';
    end if;
    if found and v_schedule.status = 'published' and private.is_end_user_request() then
      raise exception 'shifts of a published schedule cannot be deleted; cancel them instead'
        using errcode = '23514';
    end if;
    return old;
  end if;

  select * into v_schedule from public.schedules where id = new.schedule_id;
  if not found then
    return new;
  end if;

  if v_schedule.status = 'archived' then
    raise exception 'shifts of an archived schedule cannot be changed' using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' and new.schedule_id <> old.schedule_id then
    raise exception 'a shift cannot be moved to another schedule' using errcode = '23514';
  end if;

  v_local_date := (new.starts_at at time zone private.location_timezone(new.location_id))::date;
  if v_local_date < v_schedule.week_start or v_local_date > v_schedule.week_start + 6 then
    raise exception 'shift must start within the schedule week % to %',
      v_schedule.week_start, v_schedule.week_start + 6
      using errcode = '23514';
  end if;

  if new.membership_id is not null and not exists (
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

-- ---------------------------------------------------------------------------
-- delete_my_account
-- ---------------------------------------------------------------------------
create function public.delete_my_account()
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

  -- Cascades: profile, memberships, employee details, remaining shifts of archived
  -- schedules, notifications, preferences, push devices, auth sessions.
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

-- Push tokens are not readable by clients; the export lists only non-secret device facts.
create function private.my_push_devices()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'platform', d.platform, 'app_version', d.app_version,
    'created_at', d.created_at, 'last_registered_at', d.last_registered_at)), '[]'::jsonb)
  from public.push_devices d
  where d.user_id = (select auth.uid());
$$;
revoke all on function private.my_push_devices() from public, anon;
grant execute on function private.my_push_devices() to authenticated;

-- ---------------------------------------------------------------------------
-- export_my_data (security invoker: only what the caller may read under RLS)
-- ---------------------------------------------------------------------------
create function public.export_my_data()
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
    'format_version', 1,
    'exported_at', now(),
    'account', (
      select jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'email', p.email,
        'preferred_locale', p.preferred_locale, 'created_at', p.created_at)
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

revoke all on function public.delete_my_account(), public.export_my_data() from public, anon;
grant execute on function public.delete_my_account(), public.export_my_data() to authenticated;
