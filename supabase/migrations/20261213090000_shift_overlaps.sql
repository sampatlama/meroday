-- Team overlap: who works alongside the caller during each of the caller's own shifts.
--
-- Employees can only read their own shifts under RLS, so this SECURITY DEFINER function
-- returns a deliberately narrow view: for each of the caller's released shifts, the display
-- name of colleagues with a released shift at the same location that overlaps it, and the
-- overlapping interval only. A colleague's start or end outside the caller's shift is clipped
-- away; no emails, phone numbers, notes, breaks, positions or draft shifts are returned.

create function public.get_my_shift_overlaps(
  p_business_id uuid,
  p_from timestamptz,
  p_to timestamptz
)
returns table (
  shift_id uuid,
  membership_id uuid,
  full_name text,
  overlap_starts_at timestamptz,
  overlap_ends_at timestamptz
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not private.is_member(p_business_id) then
    raise exception 'not a member of this business' using errcode = '42501';
  end if;
  -- The calendar's widest view is a six-week month grid.
  if p_from is null or p_to is null or p_to - p_from > interval '62 days' then
    raise exception 'invalid date range' using errcode = '22023';
  end if;

  return query
  select mine.id,
         other.membership_id,
         nullif(btrim(p.full_name), ''),
         greatest(mine.starts_at, other.starts_at),
         least(mine.ends_at, other.ends_at)
  from public.memberships me
  join public.shifts mine
    on mine.membership_id = me.id
   and mine.business_id = me.business_id
  join public.schedules mine_sc on mine_sc.id = mine.schedule_id
  join public.shifts other
    on other.business_id = mine.business_id
   and other.location_id = mine.location_id
   and other.membership_id <> me.id
   -- Shifts last at most 24 h: bounds the scan on the starts_at side.
   and other.starts_at > mine.starts_at - interval '24 hours'
   and other.starts_at < mine.ends_at
   and other.ends_at > mine.starts_at
  join public.schedules other_sc on other_sc.id = other.schedule_id
  join public.memberships them on them.id = other.membership_id
  join public.profiles p on p.id = them.user_id
  where me.business_id = p_business_id
    and me.user_id = (select auth.uid())
    and me.status = 'active'
    and mine.starts_at >= p_from
    and mine.starts_at < p_to
    and mine.status = 'scheduled'
    and mine_sc.status in ('published', 'archived')
    and other.status = 'scheduled'
    and other_sc.status in ('published', 'archived')
    and them.status = 'active'
  order by mine.starts_at, mine.id, 4, 5, 3;
end;
$$;

comment on function public.get_my_shift_overlaps(uuid, timestamptz, timestamptz) is
  'Team overlap: colleagues overlapping the caller''s own released shifts at the same location; name and overlapping interval only.';

revoke all on function public.get_my_shift_overlaps(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.get_my_shift_overlaps(uuid, timestamptz, timestamptz) to authenticated;
