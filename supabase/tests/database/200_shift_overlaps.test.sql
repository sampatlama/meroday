-- Team overlap: get_my_shift_overlaps returns only clipped, same-location, released overlaps
-- of the caller's own shifts.
begin;
\ir ../helpers/fixtures.psql

select plan(9);

with x as (
  insert into public.locations (business_id, name) values (tests.id('business_a'), 'A5') returning id
) select tests.put('loc_a5', id) from x;
with x as (
  insert into public.locations (business_id, name) values (tests.id('business_a'), 'A6') returning id
) select tests.put('loc_a6', id) from x;

select tests.create_user(k)
from unnest(array['ov_me', 'ov_early', 'ov_late', 'ov_touch', 'ov_cancelled', 'ov_elsewhere']) as k;
select tests.add_member('m_' || k, 'business_a', k, 'employee', 'loc_a5')
from unnest(array['ov_me', 'ov_early', 'ov_late', 'ov_touch', 'ov_cancelled', 'ov_elsewhere']) as k;

with x as (
  insert into public.schedules (business_id, location_id, week_start)
  values (tests.id('business_a'), tests.id('loc_a5'), '2027-03-01') returning id
) select tests.put('sched_a5', id) from x;
with x as (
  insert into public.schedules (business_id, location_id, week_start)
  values (tests.id('business_a'), tests.id('loc_a6'), '2027-03-01') returning id
) select tests.put('sched_a6', id) from x;

create function tests.ov_shift(
  p_member text, p_location text, p_schedule text, p_start text, p_end text,
  p_status public.shift_status default 'scheduled'
)
returns uuid
language sql
as $$
  insert into public.shifts (business_id, location_id, schedule_id, membership_id, starts_at, ends_at, status)
  values (tests.id('business_a'), tests.id(p_location), tests.id(p_schedule), tests.id(p_member),
          ('2027-03-02 ' || p_start || '+00')::timestamptz,
          ('2027-03-02 ' || p_end || '+00')::timestamptz, p_status)
  returning id;
$$;

select tests.put('ov_mine', tests.ov_shift('m_ov_me', 'loc_a5', 'sched_a5', '09:00', '17:00'));
select tests.ov_shift('m_ov_early', 'loc_a5', 'sched_a5', '06:00', '12:00');
select tests.ov_shift('m_ov_late', 'loc_a5', 'sched_a5', '14:00', '20:00');
select tests.ov_shift('m_ov_touch', 'loc_a5', 'sched_a5', '17:00', '20:00');
select tests.ov_shift('m_ov_cancelled', 'loc_a5', 'sched_a5', '10:00', '12:00', 'cancelled');
select tests.ov_shift('m_ov_elsewhere', 'loc_a6', 'sched_a6', '09:00', '17:00');

create function tests.ov_result()
returns table (member uuid, starts timestamptz, ends timestamptz)
language sql
as $$
  select membership_id, overlap_starts_at, overlap_ends_at
  from public.get_my_shift_overlaps(tests.id('business_a'), '2027-03-01+00', '2027-03-08+00');
$$;
grant execute on function tests.ov_result() to authenticated;

select tests.login_as('ov_me');
select is((select count(*)::int from tests.ov_result()), 0, 'nothing from draft schedules');

select tests.logout();
update public.schedules set status = 'published'
where id in (tests.id('sched_a5'), tests.id('sched_a6'));
select tests.login_as('ov_me');

select is(
  (select array_agg(member order by starts) from tests.ov_result()),
  array[tests.id('m_ov_early'), tests.id('m_ov_late')],
  'only same-location, scheduled, truly overlapping colleagues'
);
select is(
  (select array[starts, ends] from tests.ov_result() where member = tests.id('m_ov_early')),
  array['2027-03-02 09:00+00', '2027-03-02 12:00+00']::timestamptz[],
  'an earlier start is clipped to my shift'
);
select is(
  (select array[starts, ends] from tests.ov_result() where member = tests.id('m_ov_late')),
  array['2027-03-02 14:00+00', '2027-03-02 17:00+00']::timestamptz[],
  'a later end is clipped to my shift'
);
select is(
  (select count(*)::int from public.shifts where membership_id = tests.id('m_ov_early')),
  0, 'RLS still hides the colleague''s shift itself'
);
select throws_ok(
  $$select * from public.get_my_shift_overlaps(tests.id('business_a'), '2027-01-01+00', '2027-06-01+00')$$,
  '22023', null, 'oversized ranges are rejected'
);

select tests.login_as('employee_b');
select throws_ok($$select * from tests.ov_result()$$, '42501', null, 'other businesses are rejected');
select tests.login_as('outsider');
select throws_ok($$select * from tests.ov_result()$$, '42501', null, 'outsiders are rejected');
select tests.login_anon();
select throws_ok(
  $$select * from public.get_my_shift_overlaps(gen_random_uuid(), now(), now())$$,
  '42501', null, 'anonymous callers are rejected'
);

select * from finish();
rollback;
