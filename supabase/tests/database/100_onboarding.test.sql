-- Onboarding RPC and invitation preview.
begin;
\ir ../helpers/fixtures.psql
select plan(10);

select tests.login_as('outsider');
select lives_ok(
  $$select set_config('tests.biz', public.create_business(
      p_name => '  Gasthaus Linde ', p_industry => 'hospitality',
      p_street_address => 'Lindengasse 5', p_postal_code => '1070', p_city => 'Wien')::text, true)$$,
  'owner registration creates a business with its profile'
);
select results_eq(
  $$select name, industry::text, street_address, postal_code, city, country_code, timezone
    from public.businesses where id = current_setting('tests.biz')::uuid$$,
  $$values ('Gasthaus Linde', 'hospitality', 'Lindengasse 5', '1070', 'Wien', 'AT', 'Europe/Vienna')$$,
  'profile is stored with Austria and Europe/Vienna defaults'
);
select throws_ok(
  $$select public.create_business(p_name => 'X', p_industry => 'other', p_street_address => null,
      p_postal_code => '!!', p_city => null)$$,
  '23514', null, 'invalid postal codes are rejected'
);
select is(
  tests.row_count($$update public.businesses set industry = 'retail', city = 'Graz'
                    where id = current_setting('tests.biz')::uuid$$),
  1, 'owner can edit the business profile'
);
select lives_ok(
  $$insert into public.locations (business_id, name, address)
    values (current_setting('tests.biz')::uuid, 'Hauptlokal', 'Lindengasse 5, 1070 Wien')$$,
  'owner can create the first location'
);

-- Invitation preview
select tests.login_as('owner_a');
select set_config('tests.token', token, true)
from public.create_invitation(tests.id('business_a'), 'preview@example.test', 'employee', tests.id('loc_a1'));

select tests.login_anon();
select results_eq(
  $$select business_name, location_name, role::text, email from public.get_invitation(current_setting('tests.token'))$$,
  $$values ('Business A', 'A1', 'employee', 'preview@example.test')$$,
  'anyone holding the link can preview the invitation'
);
select is(
  (select count(*)::int from public.get_invitation(repeat('f', 64))),
  0, 'unknown tokens preview nothing'
);
select throws_ok(
  $$select public.accept_invitation(current_setting('tests.token'))$$,
  '42501', null, 'the preview does not allow anonymous acceptance'
);

select tests.logout();
update public.invitations set status = 'revoked', revoked_at = now() where email = 'preview@example.test';
select tests.login_anon();
select is(
  (select count(*)::int from public.get_invitation(current_setting('tests.token'))),
  0, 'revoked invitations preview nothing'
);

select tests.login_as('employee_a1');
select throws_ok(
  $$select * from public.create_invitation(tests.id('business_a'), 'employee_a1+alt@example.test', 'manager', null)$$,
  '42501', null, 'employees cannot invite themselves (or anyone) into a business'
);

select * from finish();
rollback;
