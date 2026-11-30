-- Owners manage their business; nobody can escalate privileges.
begin;
\ir ../helpers/fixtures.psql
select plan(24);

-- ---------------------------------------------------------------------------
-- Business creation
-- ---------------------------------------------------------------------------
select tests.login_as('outsider');
select lives_ok(
  $$select set_config('tests.new_business', public.create_business(p_name => 'Neues Café', p_industry => 'hospitality', p_street_address => 'Hauptstraße 1', p_postal_code => '1010', p_city => 'Wien')::text, true)$$,
  'any signed-in user can create a business'
);
select results_eq(
  $$select role::text, status::text from public.memberships where business_id = current_setting('tests.new_business')::uuid$$,
  $$values ('owner', 'active')$$,
  'the creator automatically becomes the active owner'
);
select is(
  (select timezone from public.businesses where id = current_setting('tests.new_business')::uuid),
  'Europe/Vienna', 'business timezone is stored'
);
select throws_ok(
  $$select public.create_business(p_name => 'Bad TZ', p_industry => 'other', p_street_address => null, p_postal_code => null, p_city => null, p_timezone => 'Mars/Olympus')$$,
  '23514', null, 'invalid timezones are rejected'
);
select throws_ok(
  $$insert into public.businesses (name) values ('Direct insert')$$,
  '42501', null, 'businesses cannot be inserted directly (only through create_business)'
);
select throws_ok(
  format($$insert into public.memberships (business_id, user_id, role) values (%L, auth.uid(), 'owner')$$,
    tests.id('business_a')),
  '42501', null, 'nobody can insert a membership to join a business'
);

select tests.login_anon();
select throws_ok(
  $$select public.create_business(p_name => 'Anon Inc', p_industry => 'other', p_street_address => null, p_postal_code => null, p_city => null)$$,
  '42501', null, 'anonymous users cannot create businesses'
);

-- ---------------------------------------------------------------------------
-- Owner management
-- ---------------------------------------------------------------------------
select tests.login_as('owner_a');
select is(
  tests.row_count(format($$update public.businesses set name = 'Business A GmbH' where id = %L$$, tests.id('business_a'))),
  1, 'owner can update their business'
);
select lives_ok(
  format($$insert into public.locations (business_id, name) values (%L, 'A3')$$, tests.id('business_a')),
  'owner can add locations'
);
select lives_ok(
  format($$insert into public.positions (business_id, name) values (%L, 'Kitchen')$$, tests.id('business_a')),
  'owner can add positions'
);
select is(
  tests.row_count(format($$update public.memberships set role = 'manager' where id = %L$$, tests.id('m_employee_a1'))),
  1, 'owner can promote an employee to manager'
);
select is(
  tests.row_count(format($$update public.memberships set role = 'owner' where id = %L$$, tests.id('m_manager_a1'))),
  1, 'owner can make a manager a co-owner'
);
select is(
  (select location_id from public.memberships where id = tests.id('m_manager_a1')),
  null::uuid, 'owners never keep a location restriction'
);
select throws_ok(
  format($$update public.memberships set role = 'employee' where id = %L$$, tests.id('m_owner_a')),
  '42501', null, 'owners cannot change their own role'
);
select throws_ok(
  format($$update public.memberships set business_id = %L where id = %L$$, tests.id('business_b'), tests.id('m_employee_a2')),
  '42501', null, 'memberships cannot be moved to another business'
);
select throws_ok(
  format($$update public.memberships set user_id = %L where id = %L$$, tests.id('outsider'), tests.id('m_employee_a2')),
  '42501', null, 'memberships cannot be reassigned to another user'
);
select lives_ok(
  format($$update public.memberships set status = 'inactive' where id = %L$$, tests.id('m_employee_a2')),
  'owner can deactivate a member'
);

-- The co-owner (former manager_a1) is the only other owner; deactivating them is fine,
-- but then owner_a is the last owner and cannot be deactivated.
select lives_ok(
  format($$update public.memberships set status = 'inactive' where id = %L$$, tests.id('m_manager_a1')),
  'owner can deactivate a co-owner'
);

select tests.login_as('owner_b');
select throws_ok(
  format($$update public.memberships set status = 'inactive' where id = %L$$, tests.id('m_owner_b')),
  '23514', null, 'the last active owner cannot be deactivated'
);

-- ---------------------------------------------------------------------------
-- Escalation attempts by non-owners
-- ---------------------------------------------------------------------------
select tests.login_as('manager_a_all');
select is(
  tests.row_count(format($$update public.memberships set role = 'owner' where id = %L$$, tests.id('m_manager_a_all'))),
  0, 'manager cannot promote themselves to owner'
);
select is(
  tests.row_count(format($$update public.businesses set name = 'Mine now' where id = %L$$, tests.id('business_a'))),
  0, 'manager cannot update the business'
);
select throws_ok(
  format($$insert into public.locations (business_id, name) values (%L, 'Rogue')$$, tests.id('business_a')),
  '42501', null, 'manager cannot add locations'
);

select tests.login_as('employee_a1b');
select is(
  tests.row_count(format($$update public.memberships set status = 'active', role = 'owner' where business_id = %L$$,
    tests.id('business_a'))),
  0, 'employee cannot escalate any membership'
);

select tests.logout();
select is(
  (select role::text from public.memberships where id = tests.id('m_manager_a_all')),
  'manager', 'manager role is unchanged after escalation attempts'
);

select * from finish();
rollback;
