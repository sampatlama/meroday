-- Private PDF storage and import records are limited to owners and managers in scope.
begin;
\ir ../helpers/fixtures.psql
select plan(16);

create function tests.object_sql(p_business text, p_location text, p_file text default 'upload.pdf')
returns text
language sql
as $$
  select format(
    $f$insert into storage.objects (bucket_id, name) values ('roster-imports', %L)$f$,
    tests.id(p_business) || '/' || tests.id(p_location) || '/' || p_file
  );
$$;
grant execute on function tests.object_sql(text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Reading files
-- ---------------------------------------------------------------------------
select tests.login_as('manager_a1');
select is(
  (select count(*)::int from storage.objects where bucket_id = 'roster-imports'),
  1, 'A1 manager sees the A1 roster file only'
);
select tests.login_as('manager_a_all');
select is((select count(*)::int from storage.objects where bucket_id = 'roster-imports'), 1,
  'business-wide manager sees business A roster files');
select tests.login_as('owner_b');
select is(
  (select count(*)::int from storage.objects
   where bucket_id = 'roster-imports' and name like tests.id('business_b') || '/%'),
  1, 'owner B sees their own roster file'
);
select is(
  (select count(*)::int from storage.objects
   where bucket_id = 'roster-imports' and name like tests.id('business_a') || '/%'),
  0, 'owner B cannot see business A roster files'
);
select tests.login_as('employee_a1');
select is((select count(*)::int from storage.objects where bucket_id = 'roster-imports'), 0,
  'employees cannot read roster files');
select tests.login_as('outsider');
select is((select count(*)::int from storage.objects where bucket_id = 'roster-imports'), 0,
  'outsiders cannot read roster files');

-- ---------------------------------------------------------------------------
-- Uploading files
-- ---------------------------------------------------------------------------
select tests.login_as('manager_a1');
select lives_ok(tests.object_sql('business_a', 'loc_a1'), 'A1 manager can upload to the A1 folder');
select throws_ok(tests.object_sql('business_a', 'loc_a2'), '42501', null, 'A1 manager cannot upload to the A2 folder');
select throws_ok(tests.object_sql('business_b', 'loc_b1'), '42501', null, 'A1 manager cannot upload to business B');
select throws_ok(
  $$insert into storage.objects (bucket_id, name) values ('roster-imports', 'loose-file.pdf')$$,
  '42501', null, 'files outside the business/location folder structure are rejected'
);
select throws_ok(
  format($$insert into storage.objects (bucket_id, name) values ('roster-imports', %L)$$,
    tests.id('business_a') || '/' || tests.id('loc_a1') || '/../escape.pdf'),
  '42501', null, 'path traversal in object names is rejected'
);
select tests.login_as('employee_a1');
select throws_ok(tests.object_sql('business_a', 'loc_a1'), '42501', null, 'employees cannot upload rosters');

-- ---------------------------------------------------------------------------
-- Import records
-- ---------------------------------------------------------------------------
select tests.login_as('manager_a1');
select lives_ok(
  format($$insert into public.pdf_imports (business_id, location_id, storage_path, original_filename, file_size_bytes)
           values (%L, %L, %L, 'week50.pdf', 2048)$$,
    tests.id('business_a'), tests.id('loc_a1'), tests.id('business_a') || '/' || tests.id('loc_a1') || '/upload.pdf'),
  'manager can register an import for their location'
);
select is(
  (select uploaded_by from public.pdf_imports where original_filename = 'week50.pdf'),
  tests.id('manager_a1'),
  'the uploader is recorded from the session, not the request'
);
select throws_ok(
  format($$update public.pdf_imports set status = 'completed', extraction_result = '{}' where id = %L$$, tests.id('pdf_a1')),
  '42501', null, 'clients cannot write processing status or extraction results'
);
select throws_ok(
  format($$insert into public.pdf_imports (business_id, location_id, storage_path) values (%L, %L, %L)$$,
    tests.id('business_a'), tests.id('loc_a1'), tests.id('business_a') || '/' || tests.id('loc_a2') || '/mismatch.pdf'),
  '23514', null, 'the storage path must match the import''s location'
);

select * from finish();
rollback;
