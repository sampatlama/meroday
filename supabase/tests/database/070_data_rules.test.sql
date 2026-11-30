-- Database-level data rules: time validity, overnight/DST shifts, overlaps, relationships.
begin;
\ir ../helpers/fixtures.psql
select plan(30);

-- Helper SQL for a shift insert into the A1 draft schedule (week of 2026-11-30, Vienna).
create function tests.insert_shift_sql(p_member text, p_starts text, p_ends text, p_status text default 'scheduled')
returns text
language sql
as $$
  select format(
    $f$insert into public.shifts (business_id, location_id, schedule_id, membership_id, starts_at, ends_at, status)
       values (%L, %L, %L, %L, %L, %L, %L)$f$,
    tests.id('business_a'), tests.id('loc_a1'), tests.id('sched_a1_draft'), tests.id(p_member),
    p_starts, p_ends, p_status
  );
$$;
grant execute on function tests.insert_shift_sql(text, text, text, text) to authenticated;

-- Run as a manager so the rules are proven to hold for real client writes.
select tests.login_as('manager_a_all');


-- ---------------------------------------------------------------------------
-- Shift times
-- ---------------------------------------------------------------------------
select throws_ok(tests.insert_shift_sql('m_employee_a1b', '2026-12-02 15:00Z', '2026-12-02 07:00Z'),
  '23514', null, 'shift must end after it starts');
select throws_ok(tests.insert_shift_sql('m_employee_a1b', '2026-12-02 07:00Z', '2026-12-02 07:00Z'),
  '23514', null, 'zero-length shifts are rejected');
select throws_ok(tests.insert_shift_sql('m_employee_a1b', '2026-12-02 07:00Z', '2026-12-03 08:00Z'),
  '23514', null, 'shifts longer than 24 hours are rejected');
select lives_ok(tests.insert_shift_sql('m_employee_a1b', '2026-12-02 21:00Z', '2026-12-03 05:00Z'),
  'overnight shift (22:00-06:00 Vienna) is allowed');
select lives_ok(tests.insert_shift_sql('m_employee_a1b', '2026-12-06 22:30Z', '2026-12-07 06:30Z'),
  'shift starting Sunday 23:30 Vienna belongs to the week and may end in the next week');
select throws_ok(tests.insert_shift_sql('m_employee_a1', '2026-12-06 23:30Z', '2026-12-07 07:00Z'),
  '23514', null, 'shift starting Monday 00:30 Vienna (still Sunday in UTC) belongs to the next week');
select throws_ok(tests.insert_shift_sql('m_employee_a1', '2026-12-10 07:00Z', '2026-12-10 15:00Z'),
  '23514', null, 'shift outside the schedule week is rejected');
select throws_ok(tests.insert_shift_sql('m_employee_a1', '2026-11-29 07:00Z', '2026-11-29 15:00Z'),
  '23514', null, 'shift before the schedule week is rejected');

-- ---------------------------------------------------------------------------
-- Overlaps
-- ---------------------------------------------------------------------------
-- Fixture: employee_a1 works 2026-12-01 07:00-15:00Z in this schedule.
select throws_ok(tests.insert_shift_sql('m_employee_a1', '2026-12-01 14:00Z', '2026-12-01 18:00Z'),
  '23P01', null, 'overlapping shifts for the same employee are rejected');
select lives_ok(tests.insert_shift_sql('m_employee_a1', '2026-12-01 15:00Z', '2026-12-01 18:00Z'),
  'back-to-back shifts are allowed');
select lives_ok(tests.insert_shift_sql('m_employee_a1', '2026-12-01 08:00Z', '2026-12-01 12:00Z', 'cancelled'),
  'a cancelled shift does not block the time slot');
select lives_ok(tests.insert_shift_sql('m_employee_a1b', '2026-12-01 07:00Z', '2026-12-01 15:00Z'),
  'different employees may work at the same time');

-- ---------------------------------------------------------------------------
-- DST (Europe/Vienna switches to summer time on 2026-03-29 02:00 -> 03:00)
-- ---------------------------------------------------------------------------
select lives_ok(
  format($$insert into public.schedules (business_id, location_id, week_start) values (%L, %L, '2026-03-23')$$,
    tests.id('business_a'), tests.id('loc_a1')),
  'schedule for the DST week'
);
select lives_ok(
  format($$insert into public.shifts (business_id, location_id, schedule_id, membership_id, starts_at, ends_at)
           select business_id, location_id, id, %L, '2026-03-28 21:00Z', '2026-03-29 04:00Z'
           from public.schedules where location_id = %L and week_start = '2026-03-23'$$,
    tests.id('m_employee_a1'), tests.id('loc_a1')),
  'night shift across the DST change (22:00-06:00 local, 7 real hours) is stored'
);

-- ---------------------------------------------------------------------------
-- Schedules
-- ---------------------------------------------------------------------------
select throws_ok(
  format($$insert into public.schedules (business_id, location_id, week_start) values (%L, %L, '2026-12-15')$$,
    tests.id('business_a'), tests.id('loc_a1')),
  '23514', null, 'week_start must be a Monday'
);
select throws_ok(
  format($$insert into public.schedules (business_id, location_id, week_start) values (%L, %L, '2026-11-30')$$,
    tests.id('business_a'), tests.id('loc_a1')),
  '23505', null, 'only one schedule per location and week'
);
select throws_ok(
  format($$update public.schedules set status = 'draft' where id = %L$$, tests.id('sched_a1_pub')),
  '23514', null, 'published schedules cannot go back to draft'
);
select lives_ok(
  format($$update public.schedules set status = 'archived' where id = %L$$, tests.id('sched_a1_pub')),
  'published schedules can be archived'
);
select throws_ok(
  format($$update public.shifts set notes = 'late edit' where id = %L$$, tests.id('shift_a1_emp1_pub')),
  '23514', null, 'shifts in archived schedules are read-only'
);
select throws_ok(
  format($$delete from public.shifts where id = %L$$, tests.id('shift_a1_emp1_pub')),
  '23514', null, 'shifts in archived schedules cannot be deleted'
);

-- ---------------------------------------------------------------------------
-- Breaks
-- ---------------------------------------------------------------------------
select throws_ok(
  format($$insert into public.shift_breaks (shift_id, business_id, starts_at, ends_at)
           values (%L, %L, '2026-12-01 14:30Z', '2026-12-01 15:30Z')$$,
    tests.id('shift_a1_emp1_draft'), tests.id('business_a')),
  '23514', null, 'breaks must lie within their shift'
);
select lives_ok(
  format($$insert into public.shift_breaks (shift_id, business_id, starts_at, ends_at, is_paid)
           values (%L, %L, '2026-12-01 10:00Z', '2026-12-01 10:30Z', true)$$,
    tests.id('shift_a1_emp1_draft'), tests.id('business_a')),
  'paid break inside the shift is accepted'
);
select throws_ok(
  format($$insert into public.shift_breaks (shift_id, business_id, starts_at, ends_at)
           values (%L, %L, '2026-12-01 10:15Z', '2026-12-01 10:45Z')$$,
    tests.id('shift_a1_emp1_draft'), tests.id('business_a')),
  '23P01', null, 'overlapping breaks are rejected'
);
select throws_ok(
  format($$update public.shifts set ends_at = '2026-12-01 10:15Z' where id = %L$$, tests.id('shift_a1_emp1_draft')),
  '23514', null, 'a shift cannot be shortened so that a break falls outside it'
);

-- ---------------------------------------------------------------------------
-- Relationships and other constraints (as the database owner, bypassing RLS)
-- ---------------------------------------------------------------------------
select tests.logout();
select throws_ok(
  format($$insert into public.memberships (business_id, user_id, role) values (%L, %L, 'employee')$$,
    tests.id('business_a'), tests.id('employee_a1')),
  '23505', null, 'duplicate memberships are rejected'
);
select throws_ok(
  format($$insert into public.memberships (business_id, user_id, role, location_id) values (%L, %L, 'owner', %L)$$,
    tests.id('business_a'), tests.id('outsider'), tests.id('loc_a1')),
  '23514', null, 'owner memberships cannot be location-restricted'
);
select throws_ok(
  format($$insert into public.memberships (business_id, user_id, role, location_id) values (%L, %L, 'employee', %L)$$,
    tests.id('business_a'), tests.id('outsider'), tests.id('loc_b1')),
  '23503', null, 'a membership cannot point at another business''s location'
);
select throws_ok(
  format($$update public.shifts set position_id = %L where id = %L$$, tests.id('pos_b'), tests.id('shift_a1_emp1_draft')),
  '23503', null, 'a shift cannot use another business''s position'
);
select throws_ok(
  format($$insert into public.pdf_imports (business_id, location_id, storage_path)
           values (%L, %L, %L)$$,
    tests.id('business_a'), tests.id('loc_a1'),
    tests.id('business_a') || '/' || tests.id('loc_a1') || '/../../' || tests.id('business_b') || '/x.pdf'),
  '23514', null, 'PDF storage paths cannot escape their folder'
);
select is(
  (select preferred_locale || ':' || full_name from public.profiles where id = tests.id('owner_a')),
  'de:Owner A',
  'profiles are created automatically for new auth users (German by default)'
);

select * from finish();
rollback;
