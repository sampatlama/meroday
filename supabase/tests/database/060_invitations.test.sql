-- Secure invitation handling: hashed tokens, email binding, single use, expiry, revocation.
begin;
\ir ../helpers/fixtures.psql

select tests.create_user('new_manager');
select tests.create_user('new_employee');
select tests.create_user('unconfirmed_hire', false);

select plan(27);

-- ---------------------------------------------------------------------------
-- Creating invitations
-- ---------------------------------------------------------------------------
select tests.login_as('owner_a');
select lives_ok(
  $$select set_config('tests.manager_token', token, true), set_config('tests.manager_inv', invitation_id::text, true)
    from public.create_invitation(tests.id('business_a'), '  New_Manager@Example.test ', 'manager', null)$$,
  'owner can invite a manager'
);
select matches(current_setting('tests.manager_token'), '^[0-9a-f]{64}$', 'token is 256 bits of hex');
select is(
  (select email from public.invitations where id = current_setting('tests.manager_inv')::uuid),
  'new_manager@example.test', 'invited email is normalised'
);
select throws_ok(
  $$select * from public.create_invitation(tests.id('business_a'), 'new_manager@example.test', 'employee', tests.id('loc_a1'))$$,
  '23505', null, 'only one pending invitation per email'
);
select throws_ok(
  $$select * from public.create_invitation(tests.id('business_a'), 'someone@example.test', 'owner', null)$$,
  '42501', null, 'owner invitations are not possible'
);
select throws_ok(
  $$select * from public.create_invitation(tests.id('business_a'), 'employee_a1@example.test', 'employee', tests.id('loc_a1'))$$,
  '23505', null, 'active members cannot be invited again'
);
select throws_ok(
  format($$insert into public.invitations (business_id, email, role, token_hash)
           values (%L, 'direct@example.test', 'employee', repeat('a', 64))$$, tests.id('business_a')),
  '42501', null, 'invitations cannot be inserted directly'
);
select throws_ok(
  'select token_hash from public.invitations',
  '42501', null, 'token hashes cannot be read'
);

select tests.login_as('manager_a1');
select lives_ok(
  $$select set_config('tests.employee_token', token, true), set_config('tests.employee_inv', invitation_id::text, true)
    from public.create_invitation(tests.id('business_a'), 'new_employee@example.test', 'employee', tests.id('loc_a1'))$$,
  'manager can invite an employee to their location'
);
select results_eq(
  'select id from public.invitations',
  $$select current_setting('tests.employee_inv')::uuid$$,
  'manager sees only invitations they may manage (not the manager invitation)'
);
select throws_ok(
  $$select public.revoke_invitation(current_setting('tests.manager_inv')::uuid)$$,
  '42501', null, 'manager cannot revoke the owner''s manager invitation'
);

-- ---------------------------------------------------------------------------
-- Storage of tokens
-- ---------------------------------------------------------------------------
select tests.logout();
select is(
  (select token_hash from public.invitations where id = current_setting('tests.manager_inv')::uuid),
  encode(extensions.digest(current_setting('tests.manager_token'), 'sha256'), 'hex'),
  'only the SHA-256 hash of the token is stored'
);
select is(
  (select count(*)::int from public.invitations i
   where to_jsonb(i)::text like '%' || current_setting('tests.manager_token') || '%'),
  0, 'the raw token is not stored anywhere in the invitation'
);
select is(
  (select count(*)::int from public.audit_logs
   where table_name = 'invitations' and (new_data ? 'token_hash' or old_data ? 'token_hash')),
  0, 'token hashes are not copied into the audit log'
);

-- ---------------------------------------------------------------------------
-- Accepting
-- ---------------------------------------------------------------------------
select tests.login_as('outsider');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.manager_token'))$$,
  '42501', 'invitation is invalid or has expired',
  'a valid token is useless for a different account'
);
select throws_ok(
  $$select public.accept_invitation(repeat('0', 64))$$,
  '42501', 'invitation is invalid or has expired',
  'unknown tokens fail with the same generic message'
);

select tests.logout();
update auth.users set email = 'new_employee_unconfirmed@example.test' where id = tests.id('unconfirmed_hire');
select tests.login_as('new_manager');
select lives_ok(
  $$select set_config('tests.new_membership', public.accept_invitation(current_setting('tests.manager_token'))::text, true)$$,
  'the invited user can accept with their own account'
);
select results_eq(
  $$select role::text, status::text, business_id from public.memberships where id = current_setting('tests.new_membership')::uuid$$,
  format($$values ('manager', 'active', %L::uuid)$$, tests.id('business_a')),
  'acceptance creates an active membership with the invited role'
);
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.manager_token'))$$,
  '42501', null, 'an invitation cannot be used twice'
);

-- Unconfirmed accounts cannot accept, even with a matching email.
select tests.logout();
update auth.users set email = 'new_employee@example.test', email_confirmed_at = null where id = tests.id('new_employee');
select tests.login_as('new_employee');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.employee_token'))$$,
  '42501', null, 'accounts without a confirmed email cannot accept'
);

-- Expired invitations cannot be accepted.
select tests.logout();
update auth.users set email_confirmed_at = now() where id = tests.id('new_employee');
update public.invitations
   set created_at = now() - interval '10 days', expires_at = now() - interval '1 day'
 where id = current_setting('tests.employee_inv')::uuid;
select tests.login_as('new_employee');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.employee_token'))$$,
  '42501', null, 'expired invitations cannot be accepted'
);

-- Re-inviting after expiry works, and revoked invitations cannot be accepted.
select tests.login_as('manager_a1');
select lives_ok(
  $$select set_config('tests.employee_token2', token, true), set_config('tests.employee_inv2', invitation_id::text, true)
    from public.create_invitation(tests.id('business_a'), 'new_employee@example.test', 'employee', tests.id('loc_a1'))$$,
  'an expired invitation does not block a new one'
);
select lives_ok(
  $$select public.revoke_invitation(current_setting('tests.employee_inv2')::uuid)$$,
  'manager can revoke an invitation they manage'
);
select tests.login_as('new_employee');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.employee_token2'))$$,
  '42501', null, 'revoked invitations cannot be accepted'
);

-- Former members are reactivated with the invited role and location.
select tests.logout();
update public.memberships set status = 'inactive' where id = tests.id('m_employee_a1b');
select tests.login_as('owner_a');
select set_config('tests.return_token', token, true)
from public.create_invitation(tests.id('business_a'), 'employee_a1b@example.test', 'employee', tests.id('loc_a2'));
select tests.login_as('employee_a1b');
select is(
  public.accept_invitation(current_setting('tests.return_token')),
  tests.id('m_employee_a1b'),
  'a returning member gets their previous membership back'
);
select results_eq(
  $$select status::text, location_id from public.memberships where user_id = auth.uid()$$,
  format($$values ('active', %L::uuid)$$, tests.id('loc_a2')),
  'reactivated with the invited location'
);

select tests.login_as('employee_a1');
select is((select count(*)::int from public.invitations), 0, 'employees cannot see invitations');

select * from finish();
rollback;
