-- Profile & account settings: display-name lock and administrative renames, name at
-- invitation acceptance, profile pictures, correction requests, deletion and export.
begin;
\ir ../helpers/fixtures.psql
select plan(69);

create function tests.name_of(p_key text)
returns text
language sql stable security definer
set search_path = ''
as $$
  select p.full_name from public.profiles p where p.id = tests.id(p_key);
$$;
grant execute on function tests.name_of(text) to authenticated;

-- Snapshot of ids and relationships, to prove renames change nothing else.
create table tests.before_rename as
  select m.id, m.business_id, m.user_id, m.role, m.location_id, m.status from public.memberships m;

-- ===========================================================================
-- Employees cannot rename themselves
-- ===========================================================================
select tests.login_as('employee_a1');
select throws_ok(
  $$update public.profiles set full_name = 'Renamed' where id = auth.uid()$$,
  '42501', null, 'employee cannot update profiles.full_name directly (no column privilege)'
);
select throws_ok(
  $$select public.update_my_display_name('Renamed')$$,
  '42501', null, 'employee cannot rename themselves through the RPC'
);
select throws_ok(
  $$update public.profiles set avatar_path = auth.uid() || '/00000000-0000-0000-0000-000000000000.jpg' where id = auth.uid()$$,
  '42501', null, 'avatar_path is not directly writable'
);
select is(
  tests.row_count($$update public.profiles set preferred_locale = 'en' where id = auth.uid()$$),
  1, 'employee can change their own language'
);
select is(
  tests.row_count(format($$update public.profiles set preferred_locale = 'en' where id = %L$$, tests.id('employee_a1b'))),
  0, 'employee cannot change someone else''s language'
);
select throws_ok(
  format($$select public.set_member_display_name(%L, 'Hacked')$$, tests.id('m_employee_a1b')),
  '42501', null, 'employee cannot rename a colleague'
);
select throws_ok(
  format($$select public.set_member_display_name(%L, 'Hacked')$$, tests.id('m_employee_a1')),
  '42501', null, 'employee cannot rename themselves through the admin RPC'
);
select is(
  tests.row_count($$update public.memberships set role = 'manager' where user_id = auth.uid()$$),
  0, 'employee cannot change their role'
);
select is(
  tests.row_count($$update public.memberships set status = 'inactive' where user_id = auth.uid()$$),
  0, 'employee cannot deactivate their own membership'
);
select is(
  tests.row_count($$update public.employee_details set phone = '1' where membership_id in (select id from public.memberships where user_id = auth.uid())$$),
  0, 'employee cannot edit their own employment details'
);
select tests.logout();
select is(tests.name_of('employee_a1'), 'Employee A1', 'employee name unchanged');

-- ===========================================================================
-- Owners and managers edit their own names
-- ===========================================================================
select tests.login_as('owner_a');
select lives_ok($$select public.update_my_display_name('  Olga   Owner ')$$, 'owner renames themselves');
select is(tests.name_of('owner_a'), 'Olga Owner', 'name is trimmed and whitespace collapsed');
select throws_ok($$select public.update_my_display_name('   ')$$, '22023', null, 'blank name rejected');
select throws_ok(
  format($$select public.update_my_display_name(%L)$$, repeat('x', 201)),
  '22023', null, 'over-long name rejected'
);
select tests.login_as('manager_a1');
select lives_ok($$select public.update_my_display_name('Mia Manager')$$, 'manager renames themselves');
select tests.logout();
select is(
  (select raw_user_meta_data ->> 'full_name' from auth.users where id = tests.id('manager_a1')),
  'Mia Manager', 'auth metadata kept consistent'
);

-- A user who has not joined a business yet may still edit their name.
select tests.login_as('outsider');
select lives_ok($$select public.update_my_display_name('New Person')$$, 'user without membership can set name');
select tests.logout();

-- ===========================================================================
-- Owner renames managers and employees, not owners; cross-business denied
-- ===========================================================================
select tests.login_as('owner_a');
select lives_ok(
  format($$select public.set_member_display_name(%L, 'Max Manager')$$, tests.id('m_manager_a1')),
  'owner renames a manager'
);
select lives_ok(
  format($$select public.set_member_display_name(%L, 'Erika Employee')$$, tests.id('m_employee_a2')),
  'owner renames an employee'
);
select throws_ok(
  format($$select public.set_member_display_name(%L, 'Hacked')$$, tests.id('m_owner_a')),
  '42501', null, 'owner cannot rename themselves through the admin RPC'
);
select throws_ok(
  format($$select public.set_member_display_name(%L, 'Hacked')$$, tests.id('m_employee_b')),
  '42501', null, 'owner cannot rename a member of another business'
);
select tests.logout();
select is(tests.name_of('manager_a1'), 'Max Manager', 'manager renamed by owner');
select is(tests.name_of('employee_a2'), 'Erika Employee', 'employee renamed by owner');
select is(tests.name_of('employee_b'), 'Employee B', 'other business untouched');
select is(
  (select count(*)::int from public.audit_logs
   where table_name = 'profiles' and record_id = tests.id('employee_a2')::text
     and actor_id = tests.id('owner_a') and business_id = tests.id('business_a')
     and old_data ->> 'full_name' = 'Employee A2' and new_data ->> 'full_name' = 'Erika Employee'),
  1, 'administrative rename is audited with old and new value'
);

-- Co-owner cannot rename another owner.
update public.memberships set role = 'owner', location_id = null where id = tests.id('m_manager_a_all');
select tests.login_as('manager_a_all');
select throws_ok(
  format($$select public.set_member_display_name(%L, 'Hacked')$$, tests.id('m_owner_a')),
  '42501', null, 'an owner cannot rename another owner'
);
select tests.logout();
update public.memberships set role = 'manager' where id = tests.id('m_manager_a_all');

-- ===========================================================================
-- Manager renames employees in scope only
-- ===========================================================================
select tests.login_as('manager_a1');
select lives_ok(
  format($$select public.set_member_display_name(%L, 'Anna Employee')$$, tests.id('m_employee_a1')),
  'manager renames an employee at their location'
);
select throws_ok(
  format($$select public.set_member_display_name(%L, 'Hacked')$$, tests.id('m_employee_a2')),
  '42501', null, 'manager cannot rename an employee outside their location'
);
select throws_ok(
  format($$select public.set_member_display_name(%L, 'Hacked')$$, tests.id('m_owner_a')),
  '42501', null, 'manager cannot rename the owner'
);
select throws_ok(
  format($$select public.set_member_display_name(%L, 'Hacked')$$, tests.id('m_manager_a_all')),
  '42501', null, 'manager cannot rename another manager'
);
select throws_ok(
  format($$select public.set_member_display_name(%L, 'Hacked')$$, tests.id('m_employee_b')),
  '42501', null, 'manager cannot rename across businesses'
);
select tests.login_as('manager_a_all');
select lives_ok(
  format($$select public.set_member_display_name(%L, 'Emil Employee')$$, tests.id('m_employee_a2')),
  'business-wide manager renames any employee'
);
select tests.logout();
select is(tests.name_of('employee_a1'), 'Anna Employee', 'employee renamed by manager');
select is(tests.name_of('owner_a'), 'Olga Owner', 'owner name unchanged by failed attempts');

select ok(
  not exists (
    select 1 from tests.before_rename b
    left join public.memberships m on m.id = b.id
    where m.id is null or (m.business_id, m.user_id, m.role, m.location_id, m.status)
                    is distinct from (b.business_id, b.user_id, b.role, b.location_id, b.status)
  ),
  'renames keep every membership id, user id and relationship intact'
);

-- ===========================================================================
-- Name chosen during invitation acceptance, locked afterwards
-- ===========================================================================
select tests.create_user('invitee');
insert into public.invitations (business_id, location_id, email, role, token_hash)
values (tests.id('business_a'), tests.id('loc_a1'), 'invitee@example.test', 'employee',
        encode(extensions.digest('invite-token-1', 'sha256'), 'hex'));
select tests.login_as('invitee');
select throws_ok(
  $$select public.accept_invitation('invite-token-1', '   ')$$,
  '22023', null, 'blank name at acceptance rejected'
);
select lives_ok(
  $$select public.accept_invitation('invite-token-1', 'Ida Invitee')$$,
  'invitee accepts and chooses a name'
);
select is(tests.name_of('invitee'), 'Ida Invitee', 'chosen name stored');
select throws_ok(
  $$select public.update_my_display_name('Changed Later')$$,
  '42501', null, 'name is locked once the invitee is an employee'
);
select tests.logout();
select is(tests.name_of('invitee'), 'Ida Invitee', 'name unchanged after the lock');

-- ===========================================================================
-- Profile pictures
-- ===========================================================================
-- Supabase blocks SQL deletes from storage.objects by default; allow them in this
-- transaction so the delete RLS policies themselves can be tested.
set local storage.allow_delete_query = 'true';
create function tests.avatar_name(p_user text, p_file text default '11111111-1111-1111-1111-111111111111.jpg')
returns text language sql stable as $$ select tests.id(p_user) || '/' || p_file $$;
grant execute on function tests.avatar_name(text, text) to authenticated;

select tests.login_as('employee_a1');
select lives_ok(
  $$insert into storage.objects (bucket_id, name) values ('avatars', tests.avatar_name('employee_a1'))$$,
  'user uploads into their own folder'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('avatars', tests.avatar_name('employee_a1b'))$$,
  '42501', null, 'user cannot upload into another user''s folder'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('avatars', tests.avatar_name('employee_a1', '../x.jpg'))$$,
  '42501', null, 'path traversal rejected'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('avatars', tests.avatar_name('employee_a1', '22222222-2222-2222-2222-222222222222.gif'))$$,
  '42501', null, 'unsupported extension rejected'
);
select throws_ok(
  format($$select public.set_my_avatar(%L)$$, tests.avatar_name('employee_a1', '33333333-3333-3333-3333-333333333333.jpg')),
  '22023', null, 'cannot point the profile at a file that does not exist'
);
select is(
  public.set_my_avatar(tests.avatar_name('employee_a1')), null,
  'set own avatar (no previous picture)'
);
select tests.logout();

-- Replace: a second file; the RPC returns the previous path for deletion.
insert into storage.objects (bucket_id, name)
values ('avatars', tests.avatar_name('employee_a1', '44444444-4444-4444-4444-444444444444.webp'));
select tests.login_as('employee_a1');
select is(
  public.set_my_avatar(tests.avatar_name('employee_a1', '44444444-4444-4444-4444-444444444444.webp')),
  tests.avatar_name('employee_a1'), 'replace returns the old path'
);
select is(
  tests.row_count($$delete from storage.objects where bucket_id = 'avatars' and name = tests.avatar_name('employee_a1')$$),
  1, 'user deletes their old picture'
);
select tests.logout();

-- Someone else's picture.
insert into storage.objects (bucket_id, name) values ('avatars', tests.avatar_name('employee_a1b'));
select tests.login_as('employee_a1');
select throws_ok(
  format($$select public.set_my_avatar(%L)$$, tests.avatar_name('employee_a1b')),
  '22023', null, 'cannot use another user''s picture'
);
select is(
  tests.row_count($$delete from storage.objects where bucket_id = 'avatars' and name = tests.avatar_name('employee_a1b')$$),
  0, 'cannot delete another user''s picture'
);
select tests.login_as('manager_a1');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'avatars' and name like tests.id('employee_a1') || '/%'),
  1, 'manager in the same business sees the employee''s picture'
);
select is(
  tests.row_count($$delete from storage.objects where bucket_id = 'avatars' and name like '%' $$),
  0, 'manager cannot delete employees'' pictures'
);
select tests.login_as('owner_b');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'avatars' and name like tests.id('employee_a1') || '/%'),
  0, 'other business cannot see the picture'
);
select tests.login_as('employee_a1');
select is(public.set_my_avatar(null), tests.avatar_name('employee_a1', '44444444-4444-4444-4444-444444444444.webp'),
  'remove picture returns the old path');
select tests.logout();
select is((select avatar_path from public.profiles where id = tests.id('employee_a1')), null, 'picture removed');
select ok(
  (select allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'] and file_size_limit = 2097152 and not public
   from storage.buckets where id = 'avatars'),
  'avatars bucket is private, 2 MB, JPEG/PNG/WebP only'
);
select tests.login_as('employee_a1');
select throws_ok('select * from public.list_orphaned_avatars()', '42501', null,
  'clients cannot list orphaned avatars');
select tests.logout();

-- ===========================================================================
-- Correction requests
-- ===========================================================================
select tests.login_as('employee_a1');
select lives_ok(
  $$select public.submit_change_request('full_name', 'Anna Korrekt', 'Typo')$$,
  'employee submits a name correction'
);
select lives_ok(
  $$select public.submit_change_request('phone', '+43 1 234')$$,
  'employee submits a phone correction'
);
select throws_ok(
  $$select public.submit_change_request('role', 'owner')$$,
  '23514', null, 'unknown field rejected'
);
select tests.logout();
select tests.put('req_name', id) from public.profile_change_requests where field = 'full_name';
select tests.put('req_phone', id) from public.profile_change_requests where field = 'phone';
select tests.login_as('employee_a1b');
select is((select count(*)::int from public.profile_change_requests), 0, 'colleagues cannot see the request');
select tests.login_as('manager_a1');
select lives_ok(
  format($$select public.review_change_request(%L, true, 'ok')$$, tests.id('req_name')),
  'manager in scope approves the name request'
);
select lives_ok(
  format($$select public.review_change_request(%L, false)$$, tests.id('req_phone')),
  'manager rejects the phone request'
);
select tests.login_as('owner_b');
select is((select count(*)::int from public.profile_change_requests), 0, 'other business cannot see requests');
select tests.logout();
select is(tests.name_of('employee_a1'), 'Anna Korrekt', 'approved name request applied');

-- ===========================================================================
-- Deletion removes the new personal data; export includes it
-- ===========================================================================
select tests.login_as('employee_a1');
select is(
  (select jsonb_array_length(public.export_my_data() -> 'change_requests')), 2,
  'export contains the change requests'
);
select lives_ok('select public.delete_my_account()', 'employee can delete their own account');
select tests.logout();
select is(
  (select count(*)::int from public.audit_logs
   where (table_name = 'profiles' and record_id = tests.id('employee_a1')::text
          and (old_data ? 'full_name' or new_data ? 'full_name'))
      or (table_name = 'profile_change_requests'
          and (old_data ? 'requested_value' or new_data ? 'requested_value')
          and coalesce(new_data, old_data) ->> 'membership_id' = tests.id('m_employee_a1')::text)),
  0, 'audit log keeps no name or request content of the deleted user'
);

select * from finish();
rollback;
