-- Employees see only their own shifts (in released schedules) and permitted business info.
begin;
\ir ../helpers/fixtures.psql
select plan(34);

select tests.login_as('employee_a1');

-- ---------------------------------------------------------------------------
-- Reads
-- ---------------------------------------------------------------------------
select results_eq(
  'select id from public.shifts',
  format('select %L::uuid', tests.id('shift_a1_emp1_pub')),
  'employee sees exactly their own shift in the published schedule'
);
select is(
  (select count(*)::int from public.shifts where id = tests.id('shift_a1_emp1_draft')),
  0, 'employee cannot see their shift in a draft schedule'
);
select is(
  (select count(*)::int from public.shifts where id = tests.id('shift_a1_emp1b_pub')),
  0, 'employee cannot see a colleague''s shift'
);
select results_eq(
  'select id from public.shift_breaks',
  format('select %L::uuid', tests.id('break_a1_emp1')),
  'employee sees only the breaks of their own shifts'
);
select set_eq(
  'select id from public.schedules',
  format('values (%L::uuid), (%L::uuid)', tests.id('sched_a1_pub'), tests.id('sched_a2_pub')),
  'employee sees only published schedules of their business (no drafts)'
);
select results_eq(
  'select id from public.memberships',
  format('select %L::uuid', tests.id('m_employee_a1')),
  'employee sees only their own membership'
);
select results_eq(
  'select membership_id from public.employee_details',
  format('select %L::uuid', tests.id('m_employee_a1')),
  'employee sees only their own employee details'
);
select set_eq(
  'select id from public.profiles',
  format('values (%L::uuid), (%L::uuid), (%L::uuid), (%L::uuid)',
    tests.id('employee_a1'), tests.id('owner_a'), tests.id('manager_a1'), tests.id('manager_a_all')),
  'employee sees own profile plus owners and managers, not fellow employees'
);
select is((select count(*)::int from public.businesses), 1, 'employee sees their business');
select is((select count(*)::int from public.locations), 2, 'employee sees the business locations');
select is((select count(*)::int from public.positions), 1, 'employee sees the business positions');
select is((select count(*)::int from public.departments), 1, 'employee sees the business departments');
select is((select count(*)::int from public.invitations), 0, 'employee cannot see invitations');
select is((select count(*)::int from public.pdf_imports), 0, 'employee cannot see PDF imports');
select is((select count(*)::int from public.audit_logs), 0, 'employee cannot see audit logs');
select is((select count(*)::int from public.notifications), 1, 'employee sees their own notification');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'roster-imports'),
  0, 'employee cannot see uploaded roster PDFs'
);

-- ---------------------------------------------------------------------------
-- Writes
-- ---------------------------------------------------------------------------
select throws_ok(
  format($$insert into public.shifts (business_id, location_id, schedule_id, membership_id, starts_at, ends_at)
           values (%L, %L, %L, %L, '2026-12-09 07:00Z', '2026-12-09 15:00Z')$$,
    tests.id('business_a'), tests.id('loc_a1'), tests.id('sched_a1_pub'), tests.id('m_employee_a1')),
  '42501', null, 'employee cannot create shifts'
);
select is(
  tests.row_count(format($$update public.shifts set ends_at = ends_at + interval '1 hour' where id = %L$$,
    tests.id('shift_a1_emp1_pub'))),
  0, 'employee cannot change their own shift'
);
select is(
  tests.row_count(format($$delete from public.shifts where id = %L$$, tests.id('shift_a1_emp1_pub'))),
  0, 'employee cannot delete their own shift'
);
select is(
  tests.row_count(format($$update public.schedules set status = 'archived' where id = %L$$, tests.id('sched_a1_pub'))),
  0, 'employee cannot change schedules'
);
select is(
  tests.row_count(format($$update public.memberships set role = 'owner' where id = %L$$, tests.id('m_employee_a1'))),
  0, 'employee cannot promote themselves'
);
select is(
  tests.row_count(format($$update public.employee_details set contracted_weekly_minutes = 0 where membership_id = %L$$,
    tests.id('m_employee_a1'))),
  0, 'employee cannot edit their own contract data'
);
select throws_ok(
  format($$insert into public.locations (business_id, name) values (%L, 'Mine')$$, tests.id('business_a')),
  '42501', null, 'employee cannot create locations'
);
select throws_ok(
  format($$select * from public.create_invitation(%L, 'friend@example.test', 'employee', %L)$$,
    tests.id('business_a'), tests.id('loc_a1')),
  '42501', null, 'employee cannot invite people'
);

-- Profiles and notifications
select is(
  tests.row_count($$update public.profiles set preferred_locale = 'en' where id = auth.uid()$$),
  1, 'employee can update their own language'
);
select is(
  tests.row_count(format($$update public.profiles set preferred_locale = 'en' where id = %L$$, tests.id('owner_a'))),
  0, 'employee cannot update someone else''s profile'
);
select throws_ok(
  format($$update public.profiles set id = %L where id = auth.uid()$$, tests.id('owner_a')),
  '42501', null, 'profile id is not writable'
);
select is(
  tests.row_count('update public.notifications set read_at = now()'),
  1, 'employee can mark their own notification as read'
);
select throws_ok(
  $$update public.notifications set title = 'Forged'$$,
  '42501', null, 'employee cannot rewrite notification content'
);
select throws_ok(
  format($$insert into public.notifications (business_id, recipient_id, type, title)
           values (%L, %L, 'general', 'Spam')$$, tests.id('business_a'), tests.id('employee_a1b')),
  '42501', null, 'employee cannot create notifications'
);

-- A second employee at another location sees only their own shift.
select tests.login_as('employee_a2');
select results_eq(
  'select id from public.shifts',
  format('select %L::uuid', tests.id('shift_a2_emp2_pub')),
  'employee at A2 sees only their own shift'
);
select is((select count(*)::int from public.shift_breaks), 0, 'employee at A2 sees no breaks of others');

select tests.logout();
select is(
  (select ends_at from public.shifts where id = tests.id('shift_a1_emp1_pub')),
  '2026-12-08 15:00Z'::timestamptz,
  'shift is unchanged after the employee''s attempts'
);

select * from finish();
rollback;
