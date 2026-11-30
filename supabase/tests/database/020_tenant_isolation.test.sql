-- Users of one business can never read or write another business's data.
begin;
\ir ../helpers/fixtures.psql

-- Rows of a given business visible to the CURRENT role, across every business-owned table.
create function tests.visible_rows(p_business_id uuid)
returns integer
language sql
as $$
  select (
    (select count(*) from public.businesses where id = p_business_id)
    + (select count(*) from public.locations where business_id = p_business_id)
    + (select count(*) from public.memberships where business_id = p_business_id)
    + (select count(*) from public.departments where business_id = p_business_id)
    + (select count(*) from public.positions where business_id = p_business_id)
    + (select count(*) from public.employee_details where business_id = p_business_id)
    + (select count(*) from public.invitations where business_id = p_business_id)
    + (select count(*) from public.schedules where business_id = p_business_id)
    + (select count(*) from public.shifts where business_id = p_business_id)
    + (select count(*) from public.shift_breaks where business_id = p_business_id)
    + (select count(*) from public.pdf_imports where business_id = p_business_id)
    + (select count(*) from public.notifications where business_id = p_business_id)
    + (select count(*) from public.audit_logs where business_id = p_business_id)
  )::int;
$$;
grant execute on function tests.visible_rows(uuid) to authenticated;

select plan(26);

-- ---------------------------------------------------------------------------
-- Reads
-- ---------------------------------------------------------------------------
select tests.login_as('owner_a');
select ok(tests.visible_rows(tests.id('business_a')) > 0, 'owner A sees business A data');
select is(tests.visible_rows(tests.id('business_b')), 0, 'owner A sees nothing of business B');
select is(
  (select count(*)::int from public.profiles where id in (tests.id('owner_b'), tests.id('employee_b'))),
  0, 'owner A cannot see profiles of business B users'
);

select tests.login_as('manager_a_all');
select is(tests.visible_rows(tests.id('business_b')), 0, 'manager A sees nothing of business B');

select tests.login_as('employee_a1');
select is(tests.visible_rows(tests.id('business_b')), 0, 'employee A sees nothing of business B');

select tests.login_as('owner_b');
select ok(tests.visible_rows(tests.id('business_b')) > 0, 'owner B sees business B data');
select is(tests.visible_rows(tests.id('business_a')), 0, 'owner B sees nothing of business A');

select tests.login_as('outsider');
select is(tests.visible_rows(tests.id('business_a')), 0, 'outsider sees nothing of business A');
select is(tests.visible_rows(tests.id('business_b')), 0, 'outsider sees nothing of business B');
select is((select count(*)::int from public.profiles), 1, 'outsider sees only their own profile');

-- ---------------------------------------------------------------------------
-- Writes across tenants
-- ---------------------------------------------------------------------------
select tests.login_as('owner_a');

select throws_ok(
  format($$insert into public.locations (business_id, name) values (%L, 'Hijacked')$$, tests.id('business_b')),
  '42501', null, 'owner A cannot create a location in business B'
);
select is(
  tests.row_count(format($$update public.businesses set name = 'Hijacked' where id = %L$$, tests.id('business_b'))),
  0, 'owner A cannot rename business B'
);
select is(
  tests.row_count(format($$delete from public.locations where business_id = %L$$, tests.id('business_b'))),
  0, 'owner A cannot delete locations of business B'
);
select is(
  tests.row_count(format($$update public.memberships set status = 'inactive' where business_id = %L$$, tests.id('business_b'))),
  0, 'owner A cannot deactivate members of business B'
);
select is(
  tests.row_count(format($$update public.shifts set notes = 'x' where business_id = %L$$, tests.id('business_b'))),
  0, 'owner A cannot edit shifts of business B'
);
select throws_ok(
  format($$insert into public.schedules (business_id, location_id, week_start) values (%L, %L, '2026-12-14')$$,
    tests.id('business_b'), tests.id('loc_b1')),
  '42501', null, 'owner A cannot create a schedule in business B'
);
select throws_ok(
  format($$insert into public.shifts (business_id, location_id, schedule_id, membership_id, starts_at, ends_at)
           values (%L, %L, %L, %L, '2026-12-02 07:00Z', '2026-12-02 15:00Z')$$,
    tests.id('business_b'), tests.id('loc_b1'), tests.id('sched_b1_pub'), tests.id('m_employee_b')),
  '42501', null, 'owner A cannot add shifts to a business B schedule'
);
select throws_ok(
  format($$insert into public.shifts (business_id, location_id, schedule_id, membership_id, starts_at, ends_at)
           values (%L, %L, %L, %L, '2026-12-02 07:00Z', '2026-12-02 15:00Z')$$,
    tests.id('business_a'), tests.id('loc_a1'), tests.id('sched_a1_draft'), tests.id('m_employee_b')),
  '23503', null, 'a business A shift cannot be assigned to a business B employee'
);
select throws_ok(
  format($$insert into public.shifts (business_id, location_id, schedule_id, membership_id, starts_at, ends_at)
           values (%L, %L, %L, %L, '2026-12-02 07:00Z', '2026-12-02 15:00Z')$$,
    tests.id('business_a'), tests.id('loc_a2'), tests.id('sched_a1_draft'), tests.id('m_employee_a1')),
  '23503', null, 'a shift cannot claim a different location than its schedule'
);
select throws_ok(
  format($$insert into public.employee_details (membership_id, business_id) values (%L, %L)$$,
    tests.id('m_employee_b'), tests.id('business_a')),
  '42501', null, 'owner A cannot attach business B employees to business A'
);
select throws_ok(
  format($$select * from public.create_invitation(%L, 'spy@example.test', 'employee', %L)$$,
    tests.id('business_b'), tests.id('loc_b1')),
  '42501', null, 'owner A cannot invite people into business B'
);
select throws_ok(
  format($$insert into public.pdf_imports (business_id, location_id, storage_path) values (%L, %L, %L)$$,
    tests.id('business_b'), tests.id('loc_b1'), tests.id('business_b') || '/' || tests.id('loc_b1') || '/x.pdf'),
  '42501', null, 'owner A cannot register PDF imports for business B'
);
select is(
  (select count(*)::int from storage.objects
   where bucket_id = 'roster-imports' and name like tests.id('business_b') || '/%'),
  0, 'owner A cannot list business B roster files'
);

select tests.login_as('employee_b');
select is(
  tests.row_count(format($$update public.notifications set read_at = now() where business_id = %L$$, tests.id('business_a'))),
  0, 'employee B cannot touch business A notifications'
);

-- ---------------------------------------------------------------------------
-- Nothing actually changed
-- ---------------------------------------------------------------------------
select tests.logout();
select is((select name from public.businesses where id = tests.id('business_b')), 'Business B', 'business B name unchanged');
select is(
  (select count(*)::int from public.memberships where business_id = tests.id('business_b') and status = 'active'),
  2, 'business B memberships unchanged'
);

select * from finish();
rollback;
