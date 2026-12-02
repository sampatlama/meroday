-- Account deletion and data export: access, owner protection, open shifts, archived
-- schedules, anonymised audit log and invitations, and export content.
begin;
\ir ../helpers/fixtures.psql
select plan(27);

-- Extra data for employee_a1: push device, notification, invitation history.
insert into public.push_devices (user_id, installation_id, expo_push_token, platform, app_version)
values (tests.id('employee_a1'), gen_random_uuid(), 'ExponentPushToken[abcdefgh12345678]', 'ios', '1.0.0');
insert into public.invitations (business_id, email, role, token_hash, status, accepted_at, accepted_by)
values (tests.id('business_a'), 'employee_a1@example.test', 'employee', repeat('a', 64),
        'accepted', now(), tests.id('employee_a1'));
update public.employee_details set phone = '+43 660 1234567'
 where membership_id = tests.id('m_employee_a1');
select tests.create_user('pending_person');
insert into public.invitations (business_id, email, role, token_hash)
values (tests.id('business_a'), 'pending_person@example.test', 'employee', repeat('b', 64));

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
select tests.login_anon();
select throws_ok('select public.delete_my_account()', '42501', null, 'anon cannot delete accounts');
select throws_ok('select public.export_my_data()', '42501', null, 'anon cannot export');
select tests.logout();

-- ---------------------------------------------------------------------------
-- Export
-- ---------------------------------------------------------------------------
select tests.login_as('employee_a1');
select is(
  (select public.export_my_data() #>> '{account,email}'),
  'employee_a1@example.test', 'export contains the account'
);
select is(
  (select jsonb_array_length(public.export_my_data() -> 'shifts')),
  (select count(*)::int from public.shifts where membership_id = tests.id('m_employee_a1')),
  'export lists exactly the caller''s shifts'
);
select is(
  (select public.export_my_data() #>> '{employee_details,0,employee_number}'),
  'A-001', 'export contains employee details'
);
select ok(
  not (public.export_my_data()::text like '%ExponentPushToken%'),
  'export never contains push tokens'
);
select ok(
  not (public.export_my_data()::text like '%employee_a1b%'),
  'export contains nothing about colleagues'
);
select tests.logout();

-- ---------------------------------------------------------------------------
-- Sole owners are protected
-- ---------------------------------------------------------------------------
select tests.login_as('owner_a');
select throws_ok(
  'select public.delete_my_account()', '23514', null,
  'the only owner of a business cannot delete the account'
);
select tests.logout();
select ok(exists (select 1 from auth.users where id = tests.id('owner_a')), 'sole owner still exists');

-- A co-owner may leave.
update public.memberships set role = 'owner', location_id = null where id = tests.id('m_manager_a_all');
select tests.login_as('owner_a');
select lives_ok('select public.delete_my_account()', 'an owner with a co-owner can delete the account');
select tests.logout();
select ok(not exists (select 1 from auth.users where id = tests.id('owner_a')), 'co-owner deleted');
select is(
  (select count(*)::int from public.memberships
   where business_id = tests.id('business_a') and role = 'owner' and status = 'active'),
  1, 'the business keeps its remaining owner'
);

-- ---------------------------------------------------------------------------
-- Employee deletion keeps the schedule
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.shifts where membership_id = tests.id('m_employee_a1')),
  2, 'before: employee_a1 has two shifts (draft and published)'
);
select tests.login_as('employee_a1');
select lives_ok('select public.delete_my_account()', 'employee deletes the account');
select tests.logout();

select ok(not exists (select 1 from auth.users where id = tests.id('employee_a1')), 'auth user removed');
select ok(not exists (select 1 from public.profiles where id = tests.id('employee_a1')), 'profile removed');
select is(
  (select count(*)::int from public.memberships where user_id = tests.id('employee_a1')),
  0, 'memberships removed'
);
select is(
  (select count(*)::int from public.shifts
   where id in (tests.id('shift_a1_emp1_draft'), tests.id('shift_a1_emp1_pub'))
     and membership_id is null),
  2, 'their shifts remain as open shifts'
);
select is(
  (select count(*)::int from public.push_devices where user_id = tests.id('employee_a1')),
  0, 'push devices removed'
);
select is(
  (select count(*)::int from public.audit_logs where actor_id = tests.id('employee_a1')),
  0, 'audit log no longer names the user as actor'
);
select is(
  (select count(*)::int from public.audit_logs
   where table_name = 'employee_details'
     and (old_data ? 'employee_number' or new_data ? 'employee_number'
          or old_data ? 'phone' or new_data ? 'phone')
     and record_id = tests.id('m_employee_a1')::text),
  0, 'audit log holds no phone or employee number of the user'
);
select is(
  (select count(*)::int from public.invitations where email = 'employee_a1@example.test'),
  0, 'invitation emails of the user are anonymised'
);
select is(
  (select count(*)::int from public.audit_logs
   where table_name = 'invitations' and (old_data::text like '%employee_a1@example.test%'
         or new_data::text like '%employee_a1@example.test%')),
  0, 'audit log of invitations holds no email of the user'
);

-- Other people are untouched.
select is(
  (select count(*)::int from public.shifts where membership_id = tests.id('m_employee_a1b')),
  1, 'colleagues keep their shifts'
);

-- Pending invitations for a person who deletes their account are removed.
select tests.login_as('pending_person');
select lives_ok('select public.delete_my_account()', 'a user without memberships can delete');
select tests.logout();
select is(
  (select count(*)::int from public.invitations where email = 'pending_person@example.test'),
  0, 'pending invitations for the deleted person are removed'
);

-- ---------------------------------------------------------------------------
-- Shifts in archived schedules are deleted, not blocked
-- ---------------------------------------------------------------------------
update public.schedules set status = 'archived' where id = tests.id('sched_a1_pub');
select tests.login_as('employee_a1b');
select lives_ok('select public.delete_my_account()', 'deleting works when shifts sit in archived schedules');
select tests.logout();

select * from finish();
rollback;
