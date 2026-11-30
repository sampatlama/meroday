-- Managers manage schedules, shifts, employee details, employee invitations and PDF imports
-- for their authorized locations only, and cannot change roles.
begin;
\ir ../helpers/fixtures.psql
select plan(30);

select tests.login_as('manager_a1');

-- ---------------------------------------------------------------------------
-- Visibility
-- ---------------------------------------------------------------------------
select set_eq(
  'select id from public.schedules',
  format('values (%L::uuid), (%L::uuid), (%L::uuid)',
    tests.id('sched_a1_draft'), tests.id('sched_a1_pub'), tests.id('sched_a2_pub')),
  'A1 manager sees all A1 schedules (incl. drafts) and released schedules elsewhere'
);
select set_eq(
  'select id from public.shifts',
  format('values (%L::uuid), (%L::uuid), (%L::uuid)',
    tests.id('shift_a1_emp1_draft'), tests.id('shift_a1_emp1_pub'), tests.id('shift_a1_emp1b_pub')),
  'A1 manager sees every A1 shift and no A2 shift'
);
select is((select count(*)::int from public.memberships), 6, 'manager sees the business team');
select set_eq(
  'select membership_id from public.employee_details',
  format('values (%L::uuid)', tests.id('m_employee_a1')),
  'A1 manager sees employee details only for employees in scope'
);
select results_eq(
  'select id from public.pdf_imports',
  format('select %L::uuid', tests.id('pdf_a1')),
  'A1 manager sees A1 PDF imports only'
);
select is((select count(*)::int from public.audit_logs), 0, 'managers cannot read the audit log');

-- ---------------------------------------------------------------------------
-- Schedules and shifts
-- ---------------------------------------------------------------------------
select lives_ok(
  format($$insert into public.schedules (business_id, location_id, week_start) values (%L, %L, '2026-12-14')$$,
    tests.id('business_a'), tests.id('loc_a1')),
  'A1 manager can create an A1 schedule'
);
select throws_ok(
  format($$insert into public.schedules (business_id, location_id, week_start) values (%L, %L, '2026-12-14')$$,
    tests.id('business_a'), tests.id('loc_a2')),
  '42501', null, 'A1 manager cannot create an A2 schedule'
);
select throws_ok(
  format($$insert into public.schedules (business_id, location_id, week_start, status)
           values (%L, %L, '2026-12-21', 'published')$$, tests.id('business_a'), tests.id('loc_a1')),
  '42501', null, 'schedules cannot be inserted as already published'
);
select lives_ok(
  format($$insert into public.shifts (business_id, location_id, schedule_id, membership_id, starts_at, ends_at)
           values (%L, %L, %L, %L, '2026-12-02 07:00Z', '2026-12-02 15:00Z')$$,
    tests.id('business_a'), tests.id('loc_a1'), tests.id('sched_a1_draft'), tests.id('m_employee_a1b')),
  'A1 manager can add a shift to an A1 schedule'
);
select is(
  tests.row_count(format($$update public.shifts set notes = 'moved' where id = %L$$, tests.id('shift_a2_emp2_pub'))),
  0, 'A1 manager cannot edit A2 shifts'
);
select is(
  tests.row_count(format($$update public.shifts set notes = 'Bring keys' where id = %L$$, tests.id('shift_a1_emp1_pub'))),
  1, 'A1 manager can edit A1 shifts'
);
select throws_ok(
  format($$update public.shifts set location_id = %L where id = %L$$, tests.id('loc_a2'), tests.id('shift_a1_emp1_pub')),
  '42501', null, 'shifts cannot be moved to another location'
);
select is(
  tests.row_count(format($$update public.schedules set status = 'published' where id = %L$$, tests.id('sched_a1_draft'))),
  1, 'A1 manager can publish an A1 draft'
);
select throws_ok(
  format($$update public.schedules set published_at = '2020-01-01' where id = %L$$, tests.id('sched_a1_pub')),
  '42501', null, 'publish metadata cannot be written by clients'
);
select is(
  tests.row_count(format($$delete from public.schedules where id = %L$$, tests.id('sched_a1_pub'))),
  0, 'published schedules cannot be deleted'
);
select lives_ok(
  format($$insert into public.shift_breaks (shift_id, business_id, starts_at, ends_at)
           values (%L, %L, '2026-12-08 12:00Z', '2026-12-08 12:15Z')$$,
    tests.id('shift_a1_emp1_pub'), tests.id('business_a')),
  'A1 manager can add breaks to A1 shifts'
);
select throws_ok(
  format($$insert into public.shift_breaks (shift_id, business_id, starts_at, ends_at)
           values (%L, %L, '2026-12-01 12:00Z', '2026-12-01 12:15Z')$$,
    tests.id('shift_a2_emp2_pub'), tests.id('business_a')),
  '42501', null, 'A1 manager cannot add breaks to A2 shifts'
);

-- ---------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------
select is(
  tests.row_count(format($$update public.memberships set role = 'manager' where id = %L$$, tests.id('m_employee_a1'))),
  0, 'managers cannot change roles'
);
select is(
  tests.row_count(format($$update public.memberships set location_id = null where id = %L$$, tests.id('m_manager_a1'))),
  0, 'managers cannot widen their own location scope'
);
select is(
  tests.row_count(format($$update public.employee_details set contracted_weekly_minutes = 1800 where membership_id = %L$$,
    tests.id('m_employee_a1'))),
  1, 'A1 manager can update employee details in scope'
);
select is(
  tests.row_count(format($$update public.employee_details set contracted_weekly_minutes = 1800 where membership_id = %L$$,
    tests.id('m_employee_a2'))),
  0, 'A1 manager cannot update employee details out of scope'
);
select lives_ok(
  format($$select * from public.create_invitation(%L, 'new.hire@example.test', 'employee', %L)$$,
    tests.id('business_a'), tests.id('loc_a1')),
  'A1 manager can invite an employee to A1'
);
select throws_ok(
  format($$select * from public.create_invitation(%L, 'boss@example.test', 'manager', %L)$$,
    tests.id('business_a'), tests.id('loc_a1')),
  '42501', null, 'managers cannot invite managers'
);
select throws_ok(
  format($$select * from public.create_invitation(%L, 'other@example.test', 'employee', %L)$$,
    tests.id('business_a'), tests.id('loc_a2')),
  '42501', null, 'A1 manager cannot invite employees to A2'
);
select throws_ok(
  format($$select * from public.create_invitation(%L, 'nowhere@example.test', 'employee', null)$$,
    tests.id('business_a')),
  '42501', null, 'managers must invite employees to a specific location'
);

-- ---------------------------------------------------------------------------
-- Business-wide manager
-- ---------------------------------------------------------------------------
select tests.login_as('manager_a_all');
select is(
  tests.row_count(format($$update public.shifts set notes = 'ok' where id = %L$$, tests.id('shift_a2_emp2_pub'))),
  1, 'business-wide manager can edit A2 shifts'
);
-- 4 fixture shifts + the one manager_a1 added above.
select is((select count(*)::int from public.shifts), 5, 'business-wide manager sees all business A shifts');

-- ---------------------------------------------------------------------------
-- Effects
-- ---------------------------------------------------------------------------
select tests.logout();
select is(
  (select published_by from public.schedules where id = tests.id('sched_a1_draft')),
  tests.id('manager_a1'),
  'publishing records who published'
);
select ok(
  (select published_at > now() - interval '1 minute' from public.schedules where id = tests.id('sched_a1_pub')),
  'publish timestamp was not overwritten'
);

select * from finish();
rollback;
