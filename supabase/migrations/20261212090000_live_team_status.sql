-- Live Team status: every active member of a business (owner, manager, employee) can see who
-- is scheduled to work right now, who starts later and who is off duty.
--
-- Status is never stored. It is derived from released shifts (published or archived
-- schedules, status 'scheduled') and the current time, on the client, from the data that
-- public.get_team_status() returns. No clock-in, no location, no per-minute writes.
--
-- 1. public.get_team_status(business_id): SECURITY DEFINER read model. Employees can only read
--    their own shifts under RLS, so this function returns a deliberately narrow view of the
--    whole team: display name, role, avatar path and the current/next released shift (with its
--    breaks). No emails, phone numbers, notes, employee details or draft shifts.
-- 2. Realtime: changes that can affect someone's status broadcast a content-free
--    `team_changed` message on the private channel `team-status:<business_id>`. Clients then
--    refetch through (1), so the broadcast never carries data. Only active members of that
--    business may subscribe (policy on realtime.messages); clients cannot send on it.
-- 3. Avatars: colleagues who share an active business may view each other's profile picture
--    (they now see each other on Live Team). Profile rows (email etc.) stay as restricted as before.

-- ===========================================================================
-- 1. Read model
-- ===========================================================================
create function public.get_team_status(p_business_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not private.is_member(p_business_id) then
    raise exception 'not a member of this business' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'timezone', b.timezone,
    'server_now', now(),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'membership_id', m.id,
               'full_name', nullif(btrim(p.full_name), ''),
               'role', m.role,
               'avatar_path', p.avatar_path,
               'shifts', coalesce(sh.shifts, '[]'::jsonb)
             ) order by lower(coalesce(nullif(btrim(p.full_name), ''), '~')), m.id)
      from public.memberships m
      join public.profiles p on p.id = m.user_id
      -- At most two shifts per member: the current/next one and the one after it, so the
      -- client can move someone from "working" to "upcoming" at a boundary without a fetch.
      -- Shifts last at most 24 h, so the starts_at bound keeps this an index range scan on
      -- shifts_membership_starts_idx.
      left join lateral (
        select jsonb_agg(jsonb_build_object(
                 'id', x.id,
                 'starts_at', x.starts_at,
                 'ends_at', x.ends_at,
                 'location_name', x.location_name,
                 'breaks', x.breaks
               ) order by x.starts_at) as shifts
        from (
          select s.id, s.starts_at, s.ends_at, l.name as location_name,
                 coalesce((
                   select jsonb_agg(jsonb_build_object('starts_at', sb.starts_at, 'ends_at', sb.ends_at)
                                    order by sb.starts_at)
                   from public.shift_breaks sb
                   where sb.shift_id = s.id and sb.business_id = s.business_id
                 ), '[]'::jsonb) as breaks
          from public.shifts s
          join public.schedules sc on sc.id = s.schedule_id
          join public.locations l on l.id = s.location_id
          where s.membership_id = m.id
            and s.business_id = m.business_id
            and s.status = 'scheduled'
            and sc.status in ('published', 'archived')
            and s.starts_at > now() - interval '24 hours'
            and s.ends_at > now()
          order by s.starts_at
          limit 2
        ) x
      ) sh on true
      where m.business_id = b.id
        and m.status = 'active'
    ), '[]'::jsonb)
  )
  into v_result
  from public.businesses b
  where b.id = p_business_id;

  return v_result;
end;
$$;

comment on function public.get_team_status(uuid) is
  'Live Team: active members with their current/next released shift. Any active member of the business; narrow fields only.';

revoke all on function public.get_team_status(uuid) from public, anon;
grant execute on function public.get_team_status(uuid) to authenticated;

-- ===========================================================================
-- 2. Realtime change signal
-- ===========================================================================

-- Sends one content-free message per business. realtime.send never raises (it turns errors into
-- warnings), so a Realtime problem can never block a schedule change.
create function private.broadcast_team_change(p_business_ids uuid[])
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_business_id uuid;
begin
  for v_business_id in select distinct unnest(p_business_ids) loop
    continue when v_business_id is null;
    perform realtime.send(
      jsonb_build_object('business_id', v_business_id),
      'team_changed',
      'team-status:' || v_business_id::text,
      true
    );
  end loop;
end;
$$;

-- Shift writes: statement-level, so publishing or importing many shifts sends one message.
-- Draft shifts do not affect anyone's status and are skipped.
create function private.team_status_shifts_changed()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct n.business_id) into v_ids
    from new_rows n join public.schedules sc on sc.id = n.schedule_id
    where sc.status <> 'draft';
  elsif tg_op = 'UPDATE' then
    select array_agg(distinct n.business_id) into v_ids
    from new_rows n join public.schedules sc on sc.id = n.schedule_id
    where sc.status <> 'draft';
  else
    select array_agg(distinct o.business_id) into v_ids
    from old_rows o join public.schedules sc on sc.id = o.schedule_id
    where sc.status <> 'draft';
  end if;
  if v_ids is not null then
    perform private.broadcast_team_change(v_ids);
  end if;
  return null;
end;
$$;

create trigger shifts_team_status_insert
  after insert on public.shifts
  referencing new table as new_rows
  for each statement execute function private.team_status_shifts_changed();
create trigger shifts_team_status_update
  after update on public.shifts
  referencing new table as new_rows
  for each statement execute function private.team_status_shifts_changed();
create trigger shifts_team_status_delete
  after delete on public.shifts
  referencing old table as old_rows
  for each statement execute function private.team_status_shifts_changed();

-- Breaks drive the "on break" hint.
create function private.team_status_breaks_changed()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  if tg_op = 'DELETE' then
    select array_agg(distinct s.business_id) into v_ids
    from old_rows o
    join public.shifts s on s.id = o.shift_id
    join public.schedules sc on sc.id = s.schedule_id
    where sc.status <> 'draft';
  else
    select array_agg(distinct s.business_id) into v_ids
    from new_rows n
    join public.shifts s on s.id = n.shift_id
    join public.schedules sc on sc.id = s.schedule_id
    where sc.status <> 'draft';
  end if;
  if v_ids is not null then
    perform private.broadcast_team_change(v_ids);
  end if;
  return null;
end;
$$;

create trigger shift_breaks_team_status_insert
  after insert on public.shift_breaks
  referencing new table as new_rows
  for each statement execute function private.team_status_breaks_changed();
create trigger shift_breaks_team_status_update
  after update on public.shift_breaks
  referencing new table as new_rows
  for each statement execute function private.team_status_breaks_changed();
create trigger shift_breaks_team_status_delete
  after delete on public.shift_breaks
  referencing old table as old_rows
  for each statement execute function private.team_status_breaks_changed();

-- Publishing (or un-releasing) a schedule changes which shifts count.
create function private.team_status_schedule_changed()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.broadcast_team_change(array[new.business_id]);
  return null;
end;
$$;

create trigger schedules_team_status
  after update of status on public.schedules
  for each row
  when (old.status is distinct from new.status)
  execute function private.team_status_schedule_changed();

-- Joining, leaving (deactivation) and role changes change the member list.
create function private.team_status_membership_changed()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.broadcast_team_change(array[new.business_id]);
  return null;
end;
$$;

create trigger memberships_team_status_insert
  after insert on public.memberships
  for each row execute function private.team_status_membership_changed();
create trigger memberships_team_status_update
  after update of status, role on public.memberships
  for each row
  when (old.status is distinct from new.status or old.role is distinct from new.role)
  execute function private.team_status_membership_changed();

-- Display name or picture changes.
create function private.team_status_profile_changed()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select array_agg(m.business_id) into v_ids
  from public.memberships m
  where m.user_id = new.id and m.status = 'active';
  if v_ids is not null then
    perform private.broadcast_team_change(v_ids);
  end if;
  return null;
end;
$$;

create trigger profiles_team_status
  after update of full_name, avatar_path on public.profiles
  for each row
  when (old.full_name is distinct from new.full_name or old.avatar_path is distinct from new.avatar_path)
  execute function private.team_status_profile_changed();

-- Who may receive messages on a Live Team topic: active members of that business.
create function private.can_receive_team_status(p_topic text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_topic is null
     or p_topic !~ '^team-status:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return private.is_member(substr(p_topic, length('team-status:') + 1)::uuid);
end;
$$;

-- Subscribe only (SELECT). There is no INSERT policy for this topic, so clients cannot send.
create policy "team-status: active members receive their business's changes"
  on realtime.messages for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and private.can_receive_team_status((select realtime.topic()))
  );

revoke all on function
  private.broadcast_team_change(uuid[]),
  private.team_status_shifts_changed(),
  private.team_status_breaks_changed(),
  private.team_status_schedule_changed(),
  private.team_status_membership_changed(),
  private.team_status_profile_changed(),
  private.can_receive_team_status(text)
from public, anon, authenticated;
-- Evaluated as the subscriber inside the realtime.messages policy.
grant execute on function private.can_receive_team_status(text) to authenticated;

-- ===========================================================================
-- 3. Avatars: visible to every active colleague
-- ===========================================================================
create or replace function private.can_view_avatar_object(p_object_name text)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if p_object_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f-]{36}\.(jpg|png|webp)$' then
    return false;
  end if;
  v_owner := split_part(p_object_name, '/', 1)::uuid;
  return private.can_view_profile(v_owner)
    or exists (
      select 1
      from public.memberships me
      join public.memberships them on them.business_id = me.business_id
      where me.user_id = (select auth.uid())
        and me.status = 'active'
        and them.user_id = v_owner
        and them.status = 'active'
    );
end;
$$;
