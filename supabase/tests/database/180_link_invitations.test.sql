-- QR / link invitations: employee-only, single use, 24 h, revocable, verified email,
-- one active business per account, clear reasons for dead tokens.
begin;
\ir ../helpers/fixtures.psql

select tests.create_user('qr_joiner');
select tests.create_user('qr_second');
select tests.create_user('qr_unconfirmed', false);

-- Like tests.login_as, but the session was established with an email code (amr = otp),
-- which is what verifyOtp produces in Supabase Auth.
create function tests.login_with_code(p_key text)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', tests.id(p_key),
    'role', 'authenticated',
    'email', p_key || '@example.test',
    'amr', json_build_array(json_build_object('method', 'otp', 'timestamp', 0))
  )::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

-- Same user, but a password session (amr = password).
create function tests.login_with_password(p_key text)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', tests.id(p_key),
    'role', 'authenticated',
    'email', p_key || '@example.test',
    'amr', json_build_array(json_build_object('method', 'password', 'timestamp', 0))
  )::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

select plan(47);

-- ===========================================================================
-- Creating (authorisation and shape)
-- ===========================================================================
select tests.login_as('owner_a');
select lives_ok(
  $$select set_config('tests.t1', token, true), set_config('tests.i1', invitation_id::text, true),
           set_config('tests.e1', expires_at::text, true)
    from public.create_link_invitation(tests.id('business_a'), tests.id('loc_a1'))$$,
  'owner can create a QR invitation'
);
select matches(current_setting('tests.t1'), '^[0-9a-f]{64}$', 'QR token is 256 bits of hex');
select ok(
  current_setting('tests.e1')::timestamptz between now() + interval '23 hours 59 minutes'
                                               and now() + interval '24 hours 1 minute',
  'QR invitations expire after 24 hours'
);
select results_eq(
  $$select kind::text, email, role::text, status::text, location_id
    from public.invitations where id = current_setting('tests.i1')::uuid$$,
  format($$values ('link', null::text, 'employee', 'pending', %L::uuid)$$, tests.id('loc_a1')),
  'stored as an employee link invitation with a NULL email'
);

select tests.login_as('manager_a1');
select lives_ok(
  $$select * from public.create_link_invitation(tests.id('business_a'), tests.id('loc_a1'))$$,
  'manager can create a QR invitation for their own location'
);
select throws_ok(
  $$select * from public.create_link_invitation(tests.id('business_a'), tests.id('loc_a2'))$$,
  '42501', 'not allowed to create this invitation',
  'manager cannot create a QR invitation for another location'
);
select throws_ok(
  $$select * from public.create_link_invitation(tests.id('business_a'), null)$$,
  '42501', null, 'manager cannot create a location-less QR invitation'
);
select throws_ok(
  $$select * from public.create_link_invitation(tests.id('business_a'), tests.id('loc_b1'))$$,
  '42501', null, 'a location of another business is rejected'
);

select tests.login_as('employee_a1');
select throws_ok(
  $$select * from public.create_link_invitation(tests.id('business_a'), tests.id('loc_a1'))$$,
  '42501', null, 'employees cannot create QR invitations'
);
select tests.login_as('outsider');
select throws_ok(
  $$select * from public.create_link_invitation(tests.id('business_a'), tests.id('loc_a1'))$$,
  '42501', null, 'non-members cannot create QR invitations'
);
select tests.login_as('owner_b');
select throws_ok(
  $$select * from public.create_link_invitation(tests.id('business_a'), tests.id('loc_a1'))$$,
  '42501', null, 'an owner of another business cannot create QR invitations for business A'
);
select tests.login_anon();
select throws_ok(
  $$select * from public.create_link_invitation(tests.id('business_a'), tests.id('loc_a1'))$$,
  '42501', null, 'anonymous users cannot create QR invitations'
);

-- Unauthorised roles are impossible at the table level too.
select tests.logout();
select throws_ok(
  format($$insert into public.invitations (business_id, location_id, role, kind, token_hash)
           values (%L, %L, 'manager', 'link', repeat('b', 64))$$,
         tests.id('business_a'), tests.id('loc_a1')),
  '23514', null, 'a link invitation can never carry the manager role'
);
select throws_ok(
  format($$insert into public.invitations (business_id, location_id, email, role, kind, token_hash)
           values (%L, %L, 'x@example.test', 'employee', 'link', repeat('c', 64))$$,
         tests.id('business_a'), tests.id('loc_a1')),
  '23514', null, 'a link invitation cannot be bound to an email'
);
select throws_ok(
  format($$insert into public.invitations (business_id, role, kind, token_hash)
           values (%L, 'employee', 'email', repeat('d', 64))$$, tests.id('business_a')),
  '23514', null, 'an email invitation still requires an email'
);
select throws_ok(
  format($$insert into public.invitations (business_id, location_id, email, role, kind, token_hash)
           values (%L, %L, '', 'employee', 'email', repeat('e', 64))$$,
         tests.id('business_a'), tests.id('loc_a1')),
  '23514', null, 'an empty string is not accepted as an email'
);
select is(
  (select count(*)::int from public.notifications
   where type = 'invitation' and data ->> 'invitation_id' = current_setting('tests.i1')),
  0, 'QR invitations do not create an invitation push notice'
);
select is(
  (select count(*)::int from public.audit_logs
   where table_name = 'invitations' and new_data ? 'token_hash'),
  0, 'token hashes of QR invitations are not copied into the audit log'
);

-- ===========================================================================
-- Visibility and revocation across businesses
-- ===========================================================================
select tests.login_as('owner_b');
select is(
  (select count(*)::int from public.invitations where kind = 'link'),
  0, 'another business cannot see business A''s QR invitations'
);
select throws_ok(
  $$select public.revoke_invitation(current_setting('tests.i1')::uuid)$$,
  '42501', null, 'another business cannot revoke business A''s QR invitation'
);
select tests.login_as('employee_a1');
select is(
  (select count(*)::int from public.invitations), 0, 'employees cannot see QR invitations'
);

-- ===========================================================================
-- Public preview
-- ===========================================================================
select tests.login_anon();
select results_eq(
  $$select state, kind::text, business_name, location_name, role::text, email
    from public.preview_invitation(current_setting('tests.t1'))$$,
  $$values ('valid', 'link', 'Business A', 'A1', 'employee', null::text)$$,
  'anyone holding the QR link sees the business, location and role'
);
select results_eq(
  $$select state, business_name from public.preview_invitation(repeat('0', 64))$$,
  $$values ('not_found', null::text)$$,
  'unknown tokens are reported as not found'
);

-- ===========================================================================
-- Accepting
-- ===========================================================================
-- Email ownership must be proven in this session by an email code.
select tests.login_with_password('qr_joiner');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.t1'), 'Quinn Joiner')$$,
  '42501', 'email address not verified',
  'a password session (no email code) cannot accept a QR invitation'
);
select tests.login_as('qr_joiner');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.t1'), 'Quinn Joiner')$$,
  '42501', 'email address not verified',
  'a session without any amr claim cannot accept a QR invitation'
);
select tests.login_with_code('qr_unconfirmed');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.t1'), 'Una Confirmed')$$,
  '42501', 'email address not verified',
  'an account without a confirmed email cannot accept a QR invitation'
);
select tests.login_with_code('qr_joiner');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.t1'))$$,
  '22023', 'invalid display name',
  'the employee must choose a name when joining via QR'
);
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.t1'), '   ')$$,
  '22023', null, 'a blank name is rejected'
);

-- Account already active in another business.
select tests.login_with_code('employee_b');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.t1'), 'Bea B')$$,
  '23505', 'this account already belongs to another business',
  'an account active in another business cannot join via QR'
);
-- Account already in this business.
select tests.login_with_code('employee_a1');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.t1'), 'Emil A')$$,
  '23505', 'you are already a member of this business',
  'an existing member gets a clear message'
);
select tests.logout();
select is(
  (select status::text from public.invitations where id = current_setting('tests.i1')::uuid),
  'pending', 'failed attempts do not consume the invitation'
);

-- Valid acceptance.
select tests.login_with_code('qr_joiner');
select lives_ok(
  $$select set_config('tests.m1', public.accept_invitation(current_setting('tests.t1'), '  Quinn   Joiner ')::text, true)$$,
  'a verified new account can join via QR'
);
select tests.logout();
select results_eq(
  $$select business_id, location_id, role::text, status::text
    from public.memberships where id = current_setting('tests.m1')::uuid$$,
  format($$values (%L::uuid, %L::uuid, 'employee', 'active')$$, tests.id('business_a'), tests.id('loc_a1')),
  'the QR membership is an active employee membership in the inviting business and location'
);
select is(
  (select full_name from public.profiles where id = tests.id('qr_joiner')),
  'Quinn Joiner', 'the chosen name is stored (normalised)'
);
select results_eq(
  $$select status::text, accepted_by from public.invitations where id = current_setting('tests.i1')::uuid$$,
  format($$values ('accepted', %L::uuid)$$, tests.id('qr_joiner')),
  'the QR invitation is consumed by the joiner'
);
select is(
  (select count(*)::int from public.memberships where user_id = tests.id('qr_joiner')),
  1, 'exactly one membership was created'
);

-- Reuse.
select tests.login_with_code('qr_second');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.t1'), 'Second Person')$$,
  '42501', 'invitation has already been used',
  'a used QR invitation cannot be used again'
);
select tests.login_anon();
select results_eq(
  $$select state, business_name from public.preview_invitation(current_setting('tests.t1'))$$,
  $$values ('used', null::text)$$,
  'preview reports a used invitation without business details'
);

-- Expired.
select tests.login_as('owner_a');
select set_config('tests.t2', token, true), set_config('tests.i2', invitation_id::text, true)
from public.create_link_invitation(tests.id('business_a'), tests.id('loc_a2'));
select tests.logout();
update public.invitations
   set created_at = now() - interval '2 days', expires_at = now() - interval '1 hour'
 where id = current_setting('tests.i2')::uuid;
select tests.login_anon();
select is(
  (select state from public.preview_invitation(current_setting('tests.t2'))),
  'expired', 'preview reports an expired invitation'
);
select tests.login_with_code('qr_second');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.t2'), 'Second Person')$$,
  '42501', 'invitation has expired', 'an expired QR invitation cannot be accepted'
);

-- Revoked.
select tests.login_as('manager_a1');
select set_config('tests.t3', token, true), set_config('tests.i3', invitation_id::text, true)
from public.create_link_invitation(tests.id('business_a'), tests.id('loc_a1'));
select lives_ok(
  $$select public.revoke_invitation(current_setting('tests.i3')::uuid)$$,
  'manager can revoke their QR invitation'
);
select tests.login_anon();
select is(
  (select state from public.preview_invitation(current_setting('tests.t3'))),
  'revoked', 'preview reports a revoked invitation'
);
select tests.login_with_code('qr_second');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.t3'), 'Second Person')$$,
  '42501', 'invitation has been revoked', 'a revoked QR invitation cannot be accepted'
);

-- Email invitations get the same clear reasons and keep their email binding.
select tests.login_as('owner_a');
select set_config('tests.t4', token, true), set_config('tests.i4', invitation_id::text, true)
from public.create_invitation(tests.id('business_a'), 'qr_second@example.test', 'employee', tests.id('loc_a1'));
select tests.login_with_code('qr_unconfirmed');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.t4'))$$,
  '42501', 'invitation is invalid or has expired',
  'an email invitation still only works for the invited address'
);
select tests.login_as('owner_a');
select public.revoke_invitation(current_setting('tests.i4')::uuid);
select tests.login_as('qr_second');
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.t4'))$$,
  '42501', 'invitation has been revoked', 'revoked email invitations say so'
);

-- ===========================================================================
-- Abuse cap: at most 20 open QR invitations per business
-- ===========================================================================
select tests.login_as('owner_a');
select count(*) from (
  select public.create_link_invitation(tests.id('business_a'), tests.id('loc_a1'))
  from generate_series(1, 20 - (
    select count(*)::int from public.invitations
    where kind = 'link' and status = 'pending' and expires_at > now()
  ))
) s;
select throws_ok(
  $$select * from public.create_link_invitation(tests.id('business_a'), tests.id('loc_a1'))$$,
  '54000', null, 'the 21st open QR invitation is rejected'
);
select tests.login_as('owner_b');
select lives_ok(
  $$select * from public.create_link_invitation(tests.id('business_b'), tests.id('loc_b1'))$$,
  'the cap is per business'
);

select * from finish();
rollback;
