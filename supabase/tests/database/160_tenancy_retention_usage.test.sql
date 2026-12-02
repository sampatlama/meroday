-- One active membership per user, retention purge, usage reporting.
begin;
\ir ../helpers/fixtures.psql
select plan(16);

-- ---------------------------------------------------------------------------
-- One active membership per user
-- ---------------------------------------------------------------------------
select has_index('public', 'memberships', 'memberships_one_active_per_user', 'one-active-membership index exists');

select tests.logout();
select throws_ok(
  format($$insert into public.memberships (business_id, user_id, role, location_id) values (%L, %L, 'employee', %L)$$,
    tests.id('business_b'), tests.id('employee_a1'), tests.id('loc_b1')),
  '23505', null, 'a user cannot be active in two businesses, even as database owner'
);
select lives_ok(
  format($$insert into public.memberships (business_id, user_id, role, location_id, status) values (%L, %L, 'employee', %L, 'inactive')$$,
    tests.id('business_b'), tests.id('employee_a1'), tests.id('loc_b1')),
  'an inactive membership in another business is allowed (history)'
);
select throws_ok(
  format($$update public.memberships set status = 'active' where business_id = %L and user_id = %L$$,
    tests.id('business_b'), tests.id('employee_a1')),
  '23505', null, 'reactivating a second membership is rejected'
);

select tests.login_as('employee_a1');
select throws_ok(
  $$select public.create_business(p_name => 'Zweitfirma', p_industry => 'other', p_street_address => null, p_postal_code => null, p_city => null)$$,
  '23505', 'this account already belongs to a business',
  'members cannot create a second business'
);

-- Invitation from business B to someone already active in business A.
select tests.logout();
insert into public.invitations (business_id, location_id, email, role, token_hash)
select tests.id('business_b'), tests.id('loc_b1'), p.email, 'employee',
       encode(extensions.digest('cross-tenant-token', 'sha256'), 'hex')
from public.profiles p where p.id = tests.id('employee_a2');
select tests.login_as('employee_a2');
select throws_ok(
  $$select public.accept_invitation('cross-tenant-token')$$,
  '23505', 'this account already belongs to another business',
  'accepting an invitation from another business is rejected while active elsewhere'
);

select tests.login_as('outsider');
select lives_ok(
  $$select public.create_business(p_name => 'Erstfirma', p_industry => 'other', p_street_address => null, p_postal_code => null, p_city => null)$$,
  'users without a business can still create one'
);

-- ---------------------------------------------------------------------------
-- Retention
-- ---------------------------------------------------------------------------
select tests.logout();
insert into public.notifications (business_id, recipient_id, type, title, created_at)
values
  (tests.id('business_a'), tests.id('employee_a1'), 'general', 'old', now() - interval '200 days'),
  (tests.id('business_a'), tests.id('employee_a1'), 'general', 'new', now() - interval '10 days'),
  (tests.id('business_b'), tests.id('employee_b'), 'general', 'b old', now() - interval '200 days');
update public.businesses set notification_retention_days = 365 where id = tests.id('business_b');
insert into public.audit_logs (business_id, action, table_name, created_at)
values (tests.id('business_a'), 'INSERT', 'x', now() - interval '800 days'),
       (tests.id('business_a'), 'INSERT', 'x', now() - interval '100 days');

select lives_ok($$select private.purge_expired_data()$$, 'purge runs');
select results_eq(
  $$select title from public.notifications where title in ('old', 'new', 'b old') order by title$$,
  $$values ('b old'), ('new')$$,
  'notifications are purged per business retention setting'
);
select is(
  (select count(*)::int from public.audit_logs where table_name = 'x'),
  1, 'audit logs older than retention are purged'
);
select throws_ok(
  format($$update public.businesses set audit_log_retention_days = 30 where id = %L$$, tests.id('business_a')),
  '23514', null, 'audit log retention cannot be set below one year'
);
select isnt_empty(
  $$select 1 from cron.job where jobname = 'meroday-purge-expired-data'$$,
  'daily purge job is scheduled'
);

-- ---------------------------------------------------------------------------
-- Usage
-- ---------------------------------------------------------------------------
select tests.login_as('owner_a');
select lives_ok(
  format($$select * from public.get_business_usage(%L)$$, tests.id('business_a')),
  'owners can read their usage'
);
select throws_ok(
  format($$select * from public.get_business_usage(%L)$$, tests.id('business_b')),
  '42501', null, 'owners cannot read another business''s usage'
);
select tests.login_as('manager_a_all');
select throws_ok(
  format($$select * from public.get_business_usage(%L)$$, tests.id('business_a')),
  '42501', null, 'managers cannot read usage'
);
select throws_ok(
  $$select * from private.all_business_usage()$$,
  '42501', null, 'clients cannot call the operator overview'
);

select * from finish();
rollback;
