-- Manager scheduling: open (unassigned) shifts, atomic shift saving with breaks,
-- validated publishing, and change notifications for published schedules.

-- ---------------------------------------------------------------------------
-- Open shifts: a shift may exist before it is assigned to someone.
-- (The composite FK to memberships is skipped when membership_id is null, and the
-- overlap exclusion constraint never matches null employees.)
-- ---------------------------------------------------------------------------
alter table public.shifts alter column membership_id drop not null;
comment on column public.shifts.membership_id is 'Assigned employee; null = open (unassigned) shift.';

-- ---------------------------------------------------------------------------
-- Shift validation trigger (replaces the milestone-3 version)
--   * active-member check only for assigned shifts
--   * shifts of PUBLISHED schedules cannot be deleted by users: cancel them instead,
--     so employees see the change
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
    if found and v_schedule.status = 'archived' then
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
-- save_shift: create or update a shift together with its breaks, atomically.
-- SECURITY INVOKER: every statement runs as the caller, so RLS, column grants and all
-- triggers/constraints apply exactly as for direct table writes.
--   p_breaks: [{"starts_at": "...", "ends_at": "...", "is_paid": false}, ...]
-- ---------------------------------------------------------------------------
create function public.save_shift(
  p_shift_id uuid,
  p_schedule_id uuid,
  p_membership_id uuid,
  p_position_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_notes text,
  p_breaks jsonb default '[]'::jsonb
)
returns uuid
language plpgsql security invoker
set search_path = ''
as $$
declare
  v_schedule public.schedules%rowtype;
  v_id uuid;
  v_break jsonb;
begin
  if jsonb_typeof(coalesce(p_breaks, '[]'::jsonb)) <> 'array' then
    raise exception 'breaks must be an array' using errcode = '22023';
  end if;

  -- Visible only if the caller may see it (RLS).
  select * into v_schedule from public.schedules where id = p_schedule_id;
  if not found then
    raise exception 'schedule not found' using errcode = '42501';
  end if;

  if p_shift_id is null then
    insert into public.shifts (
      business_id, location_id, schedule_id, membership_id, position_id, starts_at, ends_at, notes
    )
    values (
      v_schedule.business_id, v_schedule.location_id, v_schedule.id, p_membership_id,
      p_position_id, p_starts_at, p_ends_at, nullif(btrim(p_notes), '')
    )
    returning id into v_id;
  else
    -- Remove old breaks first so new shift times are not checked against them.
    delete from public.shift_breaks where shift_id = p_shift_id;
    update public.shifts
       set membership_id = p_membership_id,
           position_id = p_position_id,
           starts_at = p_starts_at,
           ends_at = p_ends_at,
           notes = nullif(btrim(p_notes), '')
     where id = p_shift_id and schedule_id = p_schedule_id
    returning id into v_id;
    if v_id is null then
      raise exception 'shift not found' using errcode = '42501';
    end if;
  end if;

  for v_break in select value from jsonb_array_elements(coalesce(p_breaks, '[]'::jsonb)) loop
    insert into public.shift_breaks (shift_id, business_id, starts_at, ends_at, is_paid)
    values (
      v_id,
      v_schedule.business_id,
      (v_break ->> 'starts_at')::timestamptz,
      (v_break ->> 'ends_at')::timestamptz,
      coalesce((v_break ->> 'is_paid')::boolean, false)
    );
  end loop;

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- publish_schedule: server-side validation, then publish.
-- Publishing (via the schedules triggers) records published_at/published_by, notifies
-- every assigned employee and writes the audit log.
-- ---------------------------------------------------------------------------
create function public.publish_schedule(p_schedule_id uuid)
returns timestamptz
language plpgsql security invoker
set search_path = ''
as $$
declare
  v_schedule public.schedules%rowtype;
  v_published_at timestamptz;
begin
  select * into v_schedule from public.schedules where id = p_schedule_id for update;
  if not found or not private.can_manage_location(v_schedule.business_id, v_schedule.location_id) then
    raise exception 'schedule not found' using errcode = '42501';
  end if;
  if v_schedule.status <> 'draft' then
    raise exception 'only draft schedules can be published' using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.shifts s
    join public.memberships m on m.id = s.membership_id
    where s.schedule_id = p_schedule_id and s.status = 'scheduled' and m.status <> 'active'
  ) then
    raise exception 'schedule has shifts assigned to inactive members' using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.shifts s
    where s.schedule_id = p_schedule_id
      and s.status = 'scheduled'
      and s.ends_at - s.starts_at <= coalesce((
        select sum(b.ends_at - b.starts_at)
        from public.shift_breaks b
        where b.shift_id = s.id and not b.is_paid
      ), interval '0')
  ) then
    raise exception 'schedule has shifts without working time' using errcode = '23514';
  end if;

  update public.schedules set status = 'published' where id = p_schedule_id
  returning published_at into v_published_at;
  return v_published_at;
end;
$$;

revoke all on function
  public.save_shift(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text, jsonb),
  public.publish_schedule(uuid)
from public, anon;
grant execute on function
  public.save_shift(uuid, uuid, uuid, uuid, timestamptz, timestamptz, text, jsonb),
  public.publish_schedule(uuid)
to authenticated;

-- ---------------------------------------------------------------------------
-- Changes to published schedules: notify the affected employees with old and new values.
-- (The audit log already stores full old/new rows for every change.)
-- ---------------------------------------------------------------------------
create function private.notify_shift_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_status public.schedule_status;
  v_kind text;
  v_tz text;
  v_old jsonb;
  v_new jsonb;
begin
  select status into v_status from public.schedules where id = new.schedule_id;
  if v_status is distinct from 'published' then
    return null;
  end if;

  if tg_op = 'UPDATE'
     and (old.starts_at, old.ends_at, old.membership_id, old.status, old.position_id, old.notes)
         is not distinct from
         (new.starts_at, new.ends_at, new.membership_id, new.status, new.position_id, new.notes) then
    return null;
  end if;

  v_kind := case
    when tg_op = 'INSERT' then 'created'
    when new.status = 'cancelled' and old.status <> 'cancelled' then 'cancelled'
    when old.membership_id is distinct from new.membership_id then 'reassigned'
    else 'updated'
  end;
  v_tz := private.location_timezone(new.location_id);
  v_new := jsonb_build_object(
    'starts_at', new.starts_at, 'ends_at', new.ends_at,
    'membership_id', new.membership_id, 'status', new.status
  );
  v_old := case when tg_op = 'UPDATE' then jsonb_build_object(
    'starts_at', old.starts_at, 'ends_at', old.ends_at,
    'membership_id', old.membership_id, 'status', old.status
  ) end;

  insert into public.notifications (business_id, recipient_id, type, title, body, data)
  select
    new.business_id,
    m.user_id,
    'shift_updated',
    case
      when v_kind = 'cancelled' or (v_kind = 'reassigned' and m.id is distinct from new.membership_id) then
        case p.preferred_locale when 'de' then 'Schicht entfällt' else 'Shift removed' end
      when v_kind = 'created' or v_kind = 'reassigned' then
        case p.preferred_locale when 'de' then 'Neue Schicht' else 'New shift' end
      else
        case p.preferred_locale when 'de' then 'Schicht geändert' else 'Shift changed' end
    end,
    case p.preferred_locale
      when 'de' then to_char(new.starts_at at time zone v_tz, 'DD.MM.YYYY HH24:MI') || ' – '
        || to_char(new.ends_at at time zone v_tz, 'HH24:MI')
      else to_char(new.starts_at at time zone v_tz, 'YYYY-MM-DD HH24:MI') || ' – '
        || to_char(new.ends_at at time zone v_tz, 'HH24:MI')
    end,
    jsonb_build_object(
      'schedule_id', new.schedule_id,
      'shift_id', new.id,
      'change', v_kind,
      'old', v_old,
      'new', v_new
    )
  from public.memberships m
  join public.profiles p on p.id = m.user_id
  where m.status = 'active'
    and m.id in (new.membership_id, case when tg_op = 'UPDATE' then old.membership_id end);

  return null;
end;
$$;

create trigger shifts_notify_change
  after insert or update on public.shifts
  for each row execute function private.notify_shift_change();
