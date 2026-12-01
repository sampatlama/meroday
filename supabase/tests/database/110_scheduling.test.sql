-- Manager scheduling: open shifts, save_shift, publish_schedule, published-change rules.
begin;
\ir ../helpers/fixtures.psql

-- A second draft week at A1 to work in.
with x as (
  insert into public.schedules (business_id, location_id, week_start)
  values (tests.id('business_a'), tests.id('loc_a1'), '2026-12-14')
  returning id
)
select tests.put('sched_a1_next', id) from x;

select plan(26);

select tests.login_as('manager_a1');

-- ---------------------------------------------------------------------------
-- save_shift
-- ---------------------------------------------------------------------------
select lives_ok(
  $$select set_config('tests.shift', public.save_shift(
      null, tests.id('sched_a1_next'), tests.id('m_employee_a1'), tests.id('pos_a'),
      '2026-12-14 07:00Z', '2026-12-14 15:30Z', '  Opening shift  ',
      '[{"starts_at":"2026-12-14 11:00Z","ends_at":"2026-12-14 11:30Z","is_paid":false},
        {"starts_at":"2026-12-14 13:00Z","ends_at":"2026-12-14 13:10Z","is_paid":true}]'
    )::text, true)$$,
  'manager saves a shift with two breaks in one call'
);
select results_eq(
  $$select count(*)::int, count(*) filter (where is_paid)::int from public.shift_breaks
    where shift_id = current_setting('tests.shift')::uuid$$,
  $$values (2, 1)$$,
  'both breaks are stored, one paid'
);
select is(
  (select notes from public.shifts where id = current_setting('tests.shift')::uuid),
  'Opening shift', 'notes are trimmed'
);
select lives_ok(
  $$select public.save_shift(
      null, tests.id('sched_a1_next'), null, null,
      '2026-12-15 07:00Z', '2026-12-15 15:00Z', null, '[]')$$,
  'open (unassigned) shifts can be created'
);
select throws_ok(
  $$select public.save_shift(
      null, tests.id('sched_a1_next'), tests.id('m_employee_a1'), null,
      '2026-12-14 14:00Z', '2026-12-14 18:00Z', null, '[]')$$,
  '23P01', null, 'overlapping shifts for an employee are rejected'
);
select throws_ok(
  $$select public.save_shift(
      null, tests.id('sched_a1_next'), tests.id('m_employee_a1b'), null,
      '2026-12-16 07:00Z', '2026-12-16 15:00Z', null,
      '[{"starts_at":"2026-12-16 16:00Z","ends_at":"2026-12-16 16:30Z","is_paid":false}]')$$,
  '23514', null, 'a break outside the shift rejects the whole save'
);
select throws_ok(
  $$select public.save_shift(
      null, tests.id('sched_a1_next'), tests.id('m_employee_a1b'), null,
      '2026-12-16 07:00Z', '2026-12-16 15:00Z', null,
      '[{"starts_at":"2026-12-16 11:00Z","ends_at":"2026-12-16 11:30Z"}]')$$,
  '22023', null, 'a break without is_paid is rejected (never assumed unpaid)'
);
select is(
  (select count(*)::int from public.shifts
   where membership_id = tests.id('m_employee_a1b') and starts_at = '2026-12-16 07:00Z'),
  0, 'nothing is half-saved when a break is invalid'
);
select lives_ok(
  $$select public.save_shift(
      current_setting('tests.shift')::uuid, tests.id('sched_a1_next'), tests.id('m_employee_a1'), tests.id('pos_a'),
      '2026-12-14 06:00Z', '2026-12-14 10:00Z', 'Shorter', '[]')$$,
  'editing replaces breaks, so a shorter shift does not conflict with old breaks'
);
select is(
  (select count(*)::int from public.shift_breaks where shift_id = current_setting('tests.shift')::uuid),
  0, 'old breaks are gone after the edit'
);
select lives_ok(
  $$select public.save_shift(
      null, tests.id('sched_a1_next'), tests.id('m_employee_a1b'), null,
      '2026-12-17 21:00Z', '2026-12-18 05:00Z', 'Night', '[]')$$,
  'overnight shifts are supported'
);
select throws_ok(
  $$select public.save_shift(
      null, tests.id('sched_a2_pub'), tests.id('m_employee_a2'), null,
      '2026-12-02 07:00Z', '2026-12-02 15:00Z', null, '[]')$$,
  '42501', null, 'managers cannot save shifts at other locations'
);

select tests.login_as('employee_a1');
select throws_ok(
  $$select public.save_shift(
      null, tests.id('sched_a1_next'), tests.id('m_employee_a1'), null,
      '2026-12-19 07:00Z', '2026-12-19 15:00Z', null, '[]')$$,
  '42501', null, 'employees cannot create shifts'
);
select is(
  (select count(*)::int from public.shifts where schedule_id = tests.id('sched_a1_next')),
  0, 'employees do not see draft shifts'
);

-- ---------------------------------------------------------------------------
-- publish_schedule
-- ---------------------------------------------------------------------------
select tests.login_as('employee_a1');
select throws_ok(
  $$select public.publish_schedule(tests.id('sched_a1_next'))$$,
  '42501', null, 'employees cannot publish'
);

-- Invalid: a shift whose unpaid breaks cover the whole shift.
select tests.logout();
insert into public.shifts (business_id, location_id, schedule_id, membership_id, starts_at, ends_at)
values (tests.id('business_a'), tests.id('loc_a1'), tests.id('sched_a1_next'), tests.id('m_manager_a1'),
        '2026-12-19 08:00Z', '2026-12-19 08:30Z');
insert into public.shift_breaks (shift_id, business_id, starts_at, ends_at)
select id, business_id, starts_at, ends_at from public.shifts
where membership_id = tests.id('m_manager_a1') and starts_at = '2026-12-19 08:00Z';

select tests.login_as('manager_a1');
select throws_ok(
  $$select public.publish_schedule(tests.id('sched_a1_next'))$$,
  '23514', 'schedule has shifts without working time',
  'schedules with shifts that have no working time cannot be published'
);
select tests.logout();
delete from public.shifts where membership_id = tests.id('m_manager_a1') and starts_at = '2026-12-19 08:00Z';

-- Invalid: a shift assigned to someone who has since been deactivated.
update public.memberships set status = 'inactive' where id = tests.id('m_employee_a1b');
select tests.login_as('manager_a1');
select throws_ok(
  $$select public.publish_schedule(tests.id('sched_a1_next'))$$,
  '23514', 'schedule has shifts assigned to inactive members',
  'schedules with shifts for inactive members cannot be published'
);
select tests.logout();
update public.memberships set status = 'active' where id = tests.id('m_employee_a1b');

select tests.login_as('manager_a1');
select lives_ok(
  $$select public.publish_schedule(tests.id('sched_a1_next'))$$,
  'a valid schedule (incl. an open shift) is published'
);
select tests.logout();
select results_eq(
  $$select status::text, published_by from public.schedules where id = tests.id('sched_a1_next')$$,
  format($$values ('published', %L::uuid)$$, tests.id('manager_a1')),
  'publication records status and publisher'
);
select set_eq(
  $$select recipient_id from public.notifications
    where type = 'schedule_published' and data ->> 'schedule_id' = tests.id('sched_a1_next')::text$$,
  format($$values (%L::uuid), (%L::uuid)$$, tests.id('employee_a1'), tests.id('employee_a1b')),
  'only assigned employees are notified (open shifts notify nobody)'
);
select ok(
  exists (select 1 from public.audit_logs where table_name = 'schedules'
          and record_id = tests.id('sched_a1_next')::text and new_data ->> 'status' = 'published'),
  'publication is in the audit log'
);

select tests.login_as('employee_a1');
select is(
  (select count(*)::int from public.shifts where schedule_id = tests.id('sched_a1_next')),
  1, 'after publishing, the employee sees exactly their own shift'
);

-- ---------------------------------------------------------------------------
-- Updating a published schedule
-- ---------------------------------------------------------------------------
select tests.login_as('manager_a1');
select lives_ok(
  $$select public.save_shift(
      current_setting('tests.shift')::uuid, tests.id('sched_a1_next'), tests.id('m_employee_a1'), tests.id('pos_a'),
      '2026-12-14 07:00Z', '2026-12-14 12:00Z', 'Moved', '[]')$$,
  'published shifts can be edited'
);
select throws_ok(
  format($$delete from public.shifts where id = %L$$, current_setting('tests.shift')),
  '23514', null, 'published shifts cannot be deleted (cancel instead)'
);
select lives_ok(
  format($$update public.shifts set status = 'cancelled' where id = %L$$, current_setting('tests.shift')),
  'published shifts can be cancelled'
);

select tests.logout();
select results_eq(
  $$select data ->> 'change', data -> 'old' ->> 'ends_at', data -> 'new' ->> 'ends_at'
    from public.notifications
    where type in ('shift_updated', 'shift_cancelled') and data ->> 'shift_id' = current_setting('tests.shift')
    order by data ->> 'change' desc$$,
  $$values ('updated', '2026-12-14T10:00:00+00:00', '2026-12-14T12:00:00+00:00'),
           ('cancelled', '2026-12-14T12:00:00+00:00', '2026-12-14T12:00:00+00:00')$$,
  'the employee is notified of each change with old and new values'
);

select * from finish();
rollback;
