-- Live Team: get_team_status read model, tenant isolation, Realtime topic access, avatars.
-- Shifts are created relative to now() (fixed inside the transaction) at a fresh location A3,
-- so the fixture's fixed-date shifts never interfere.
begin;
\ir ../helpers/fixtures.psql

select plan(32);

with x as (
  insert into public.locations (business_id, name) values (tests.id('business_a'), 'A3') returning id
) select tests.put('loc_a3', id) from x;
with x as (
  insert into public.locations (business_id, name) values (tests.id('business_a'), 'A4 drafts') returning id
) select tests.put('loc_a4', id) from x;

select tests.create_user(k)
from unnest(array['live_working', 'live_upcoming', 'live_finished', 'live_multi', 'live_overnight',
                  'live_cancelled', 'live_draft', 'live_many', 'live_inactive']) as k;
select tests.add_member('m_' || k, 'business_a', k, 'employee', 'loc_a3')
from unnest(array['live_working', 'live_upcoming', 'live_finished', 'live_multi', 'live_overnight',
                  'live_cancelled', 'live_draft', 'live_many', 'live_inactive']) as k;

-- Inserts a shift, creating the (draft) schedule of its local week at that location if needed.
create function tests.live_shift(
  p_member text, p_location text, p_starts timestamptz, p_ends timestamptz,
  p_status public.shift_status default 'scheduled'
)
returns uuid
language plpgsql
as $$
declare
  v_week date := date_trunc('week', p_starts at time zone 'Europe/Vienna')::date;
  v_schedule uuid;
  v_shift uuid;
begin
  select id into v_schedule from public.schedules
  where location_id = tests.id(p_location) and week_start = v_week;
  if v_schedule is null then
    insert into public.schedules (business_id, location_id, week_start)
    values (tests.id('business_a'), tests.id(p_location), v_week)
    returning id into v_schedule;
  end if;
  insert into public.shifts (business_id, location_id, schedule_id, membership_id, starts_at, ends_at, status)
  values (tests.id('business_a'), tests.id(p_location), v_schedule, tests.id(p_member), p_starts, p_ends, p_status)
  returning id into v_shift;
  return v_shift;
end;
$$;

-- Returns the member entry of get_team_status for a fixture membership key.
create function tests.live_member(p_result jsonb, p_member text)
returns jsonb
language sql stable
as $$
  select e from jsonb_array_elements(p_result -> 'members') e
  where (e ->> 'membership_id')::uuid = tests.id(p_member);
$$;
grant execute on function tests.live_member(jsonb, text) to authenticated;

select tests.put('shift_working', tests.live_shift('m_live_working', 'loc_a3', now() - interval '1 hour', now() + interval '3 hours'));
insert into public.shift_breaks (shift_id, business_id, starts_at, ends_at)
values (tests.id('shift_working'), tests.id('business_a'), now() - interval '10 minutes', now() + interval '20 minutes');
select tests.live_shift('m_live_upcoming', 'loc_a3', now() + interval '2 hours', now() + interval '6 hours');
select tests.live_shift('m_live_finished', 'loc_a3', now() - interval '10 hours', now() - interval '2 hours');
select tests.live_shift('m_live_multi', 'loc_a3', now() - interval '8 hours', now() - interval '4 hours');
select tests.put('shift_multi_next', tests.live_shift('m_live_multi', 'loc_a3', now() + interval '1 hour', now() + interval '5 hours'));
select tests.put('shift_overnight', tests.live_shift('m_live_overnight', 'loc_a3', now() - interval '20 hours', now() + interval '2 hours'));
select tests.live_shift('m_live_cancelled', 'loc_a3', now() - interval '1 hour', now() + interval '1 hour', 'cancelled');
select tests.live_shift('m_live_draft', 'loc_a4', now() - interval '1 hour', now() + interval '1 hour');
select tests.live_shift('m_live_many', 'loc_a3', now() + make_interval(days => d), now() + make_interval(days => d, hours => 4))
from generate_series(1, 3) d;
update public.schedules set status = 'published' where location_id = tests.id('loc_a3');
update public.memberships set status = 'inactive' where id = tests.id('m_live_inactive');

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
select tests.login_as('employee_a1');
select lives_ok($$select public.get_team_status(tests.id('business_a'))$$, 'employees can load their team');
select set_config('tests.result', public.get_team_status(tests.id('business_a'))::text, true);

select is(
  jsonb_array_length(current_setting('tests.result')::jsonb -> 'members'),
  14, 'an employee sees every active member of their business (6 fixture + 8 active live members)'
);
select is(
  (select count(*)::int from public.memberships where business_id = tests.id('business_a')),
  1, 'while RLS still limits the employee to their own membership row'
);
select is(current_setting('tests.result')::jsonb ->> 'timezone', 'Europe/Vienna', 'business timezone is returned');
select ok((current_setting('tests.result')::jsonb ->> 'server_now') is not null, 'server time is returned');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(tests.live_member(current_setting('tests.result')::jsonb, 'm_live_working')) k),
  array['avatar_path', 'full_name', 'membership_id', 'role', 'shifts'],
  'only display fields are exposed (no email, phone or details)'
);
select is(
  (select array_agg(k order by k) from jsonb_object_keys(tests.live_member(current_setting('tests.result')::jsonb, 'm_live_working') -> 'shifts' -> 0) k),
  array['breaks', 'ends_at', 'id', 'location_name', 'starts_at'],
  'shift entries carry times, location and breaks only (no notes)'
);
select is(tests.live_member(current_setting('tests.result')::jsonb, 'm_live_inactive'), null, 'inactive members are excluded');
select is(tests.live_member(current_setting('tests.result')::jsonb, 'm_employee_b'), null, 'members of other businesses are excluded');

select tests.login_as('manager_a1');
select lives_ok($$select public.get_team_status(tests.id('business_a'))$$, 'managers can load the team (also outside their location)');
select is(
  tests.live_member(public.get_team_status(tests.id('business_a')), 'm_live_working') -> 'shifts' -> 0 ->> 'location_name',
  'A3', 'a manager of A1 sees status for A3 staff'
);
select tests.login_as('owner_a');
select lives_ok($$select public.get_team_status(tests.id('business_a'))$$, 'owners can load the team');

select tests.login_as('employee_b');
select throws_ok($$select public.get_team_status(tests.id('business_a'))$$, '42501', null, 'members of another business are rejected');
select tests.login_as('outsider');
select throws_ok($$select public.get_team_status(tests.id('business_a'))$$, '42501', null, 'outsiders are rejected');
select tests.login_anon();
select throws_ok($$select public.get_team_status(tests.id('business_a'))$$, '42501', null, 'anonymous callers are rejected');
select tests.logout();
update public.memberships set status = 'inactive' where id = tests.id('m_employee_a1b');
select tests.login_as('employee_a1b');
select throws_ok($$select public.get_team_status(tests.id('business_a'))$$, '42501', null, 'deactivated members lose access');
select tests.logout();
update public.memberships set status = 'active' where id = tests.id('m_employee_a1b');

-- ---------------------------------------------------------------------------
-- Shift selection (status itself is derived on the client from these shifts)
-- ---------------------------------------------------------------------------
select tests.login_as('employee_a1');
select is(
  (tests.live_member(current_setting('tests.result')::jsonb, 'm_live_working') -> 'shifts' -> 0 ->> 'id')::uuid,
  tests.id('shift_working'), 'a currently active shift is returned first'
);
select is(
  jsonb_array_length(tests.live_member(current_setting('tests.result')::jsonb, 'm_live_working') -> 'shifts' -> 0 -> 'breaks'),
  1, 'its breaks are included'
);
select is(
  jsonb_array_length(tests.live_member(current_setting('tests.result')::jsonb, 'm_live_upcoming') -> 'shifts'),
  1, 'a future shift is returned'
);
select is(
  tests.live_member(current_setting('tests.result')::jsonb, 'm_live_finished') -> 'shifts',
  '[]'::jsonb, 'finished shifts are not returned'
);
select is(
  (tests.live_member(current_setting('tests.result')::jsonb, 'm_live_multi') -> 'shifts' -> 0 ->> 'id')::uuid,
  tests.id('shift_multi_next'), 'with several shifts on a day, the earlier finished one is skipped'
);
select is(
  (tests.live_member(current_setting('tests.result')::jsonb, 'm_live_overnight') -> 'shifts' -> 0 ->> 'id')::uuid,
  tests.id('shift_overnight'), 'an overnight shift that started yesterday is still current'
);
select is(
  tests.live_member(current_setting('tests.result')::jsonb, 'm_live_cancelled') -> 'shifts',
  '[]'::jsonb, 'cancelled shifts are ignored'
);
select is(
  tests.live_member(current_setting('tests.result')::jsonb, 'm_live_draft') -> 'shifts',
  '[]'::jsonb, 'shifts in draft schedules are ignored'
);
select is(
  jsonb_array_length(tests.live_member(current_setting('tests.result')::jsonb, 'm_live_many') -> 'shifts'),
  2, 'at most the next two shifts are returned per member'
);
select ok(
  (select bool_and((s ->> 'starts_at')::timestamptz > now())
   from jsonb_array_elements(tests.live_member(current_setting('tests.result')::jsonb, 'm_live_many') -> 'shifts') s),
  'and they are the nearest future ones'
);

-- ---------------------------------------------------------------------------
-- Realtime topic access
-- ---------------------------------------------------------------------------
select ok(private.can_receive_team_status('team-status:' || tests.id('business_a')), 'members may subscribe to their business topic');
select ok(not private.can_receive_team_status('team-status:' || tests.id('business_b')), 'but not to another business''s topic');
select ok(not private.can_receive_team_status('team-status:not-a-uuid'), 'malformed topics are rejected');
select ok(not private.can_receive_team_status('other:' || tests.id('business_a')), 'other topic prefixes are rejected');

-- ---------------------------------------------------------------------------
-- Avatars: colleagues in the same business
-- ---------------------------------------------------------------------------
select ok(
  private.can_view_avatar_object(tests.id('employee_a2') || '/11111111-1111-1111-1111-111111111111.jpg'),
  'employees may view a colleague''s picture'
);
select tests.login_as('employee_b');
select ok(
  not private.can_view_avatar_object(tests.id('employee_a2') || '/11111111-1111-1111-1111-111111111111.jpg'),
  'but not a picture from another business'
);
select tests.logout();

select * from finish();
rollback;
