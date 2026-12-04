-- PDF import review: row visibility, trigger validation, column grants and the atomic
-- confirm_pdf_import (drafts only, duplicates skipped, nothing silently ignored).
begin;
\ir ../helpers/fixtures.psql

create function tests.add_row(
  p_import text, p_index integer, p_member text, p_date date, p_start time, p_end time,
  p_break integer default null, p_name text default 'Name', p_issues jsonb default '[]'
) returns uuid
language sql
as $$
  insert into public.pdf_import_rows (
    import_id, business_id, location_id, row_index, extracted_name, matched_membership_id,
    shift_date, start_time, end_time, break_minutes, confidence, validation_errors)
  select i.id, i.business_id, i.location_id, p_index, p_name,
         case when p_member is null then null else tests.id(p_member) end,
         p_date, p_start, p_end, p_break, 0.9, p_issues
  from public.pdf_imports i where i.id = tests.id(p_import)
  returning id;
$$;

-- Main import at A1 (week of 2026-12-21 has no schedule yet).
update public.pdf_imports set status = 'needs_review' where id = tests.id('pdf_a1');
select tests.put('row0', tests.add_row('pdf_a1', 0, 'm_employee_a1', '2026-12-21', '08:00', '16:00', 30));
select tests.put('row1', tests.add_row('pdf_a1', 1, 'm_employee_a1b', '2026-12-22', '22:00', '06:00', null,
  'Emploee A1b', '[{"code": "fuzzyName", "severity": "warning"}]'));
select tests.put('row2', tests.add_row('pdf_a1', 2, null, '2026-12-23', '08:00', '12:00', null, 'Unknown Person'));
-- Same as the existing draft shift_a1_emp1_draft (08:00–16:00 Vienna on 1 Dec).
select tests.put('row3', tests.add_row('pdf_a1', 3, 'm_employee_a1', '2026-12-01', '08:00', '16:00'));

-- Second import whose row falls into a published week.
with x as (
  insert into public.pdf_imports (business_id, location_id, storage_path, original_filename, file_size_bytes, status)
  values (tests.id('business_a'), tests.id('loc_a1'),
          tests.id('business_a') || '/' || tests.id('loc_a1') || '/second.pdf', 'second.pdf', 900, 'needs_review')
  returning id
) select tests.put('pdf_a1_pub', id) from x;
select tests.put('row_pub', tests.add_row('pdf_a1_pub', 0, 'm_employee_a1b', '2026-12-21', '09:00', '13:00'));
select tests.put('row_pub2', tests.add_row('pdf_a1_pub', 1, 'm_employee_a1b', '2026-12-09', '09:00', '13:00'));
update public.pdf_import_rows set review_status = 'approved' where import_id = tests.id('pdf_a1_pub');

-- Third import overlapping an existing shift.
with x as (
  insert into public.pdf_imports (business_id, location_id, storage_path, original_filename, file_size_bytes, status)
  values (tests.id('business_a'), tests.id('loc_a1'),
          tests.id('business_a') || '/' || tests.id('loc_a1') || '/third.pdf', 'third.pdf', 900, 'needs_review')
  returning id
) select tests.put('pdf_a1_overlap', id) from x;
select tests.put('row_ov', tests.add_row('pdf_a1_overlap', 0, 'm_employee_a1', '2026-12-01', '12:00', '18:00'));
update public.pdf_import_rows set review_status = 'approved' where import_id = tests.id('pdf_a1_overlap');

select plan(46);

-- ---------------------------------------------------------------------------
-- Retention and duplicates
-- ---------------------------------------------------------------------------
select ok(
  (select retain_until between now() + interval '364 days' and now() + interval '366 days'
   from public.pdf_imports where id = tests.id('pdf_a1')),
  'retain_until follows the business retention setting (365 days by default)'
);
update public.pdf_imports set file_sha256 = repeat('a', 64) where id = tests.id('pdf_a1');
select throws_ok(
  format($$insert into public.pdf_imports (business_id, location_id, storage_path, file_sha256, status)
           values (%L, %L, %L, %L, 'needs_review')$$,
    tests.id('business_a'), tests.id('loc_a1'),
    tests.id('business_a') || '/' || tests.id('loc_a1') || '/again.pdf', repeat('a', 64)),
  '23505', null, 'the same file cannot be imported twice at a location'
);

-- ---------------------------------------------------------------------------
-- Trigger validation
-- ---------------------------------------------------------------------------
select ok(
  (select validation_errors @> '[{"code": "unmatchedEmployee", "severity": "error"}]'
   from public.pdf_import_rows where id = tests.id('row2')),
  'an unmatched name is a blocking error'
);
select is(
  (select jsonb_array_length(validation_errors) from public.pdf_import_rows where id = tests.id('row0')),
  0, 'a complete row has no errors'
);
select ok(
  (select not validation_errors @> '[{"code": "breakTooLong"}]' and
          not validation_errors @> '[{"code": "zeroLength"}]'
   from public.pdf_import_rows where id = tests.id('row1')),
  'overnight shifts are valid'
);

-- ---------------------------------------------------------------------------
-- Visibility
-- ---------------------------------------------------------------------------
select tests.login_as('employee_a1');
select is((select count(*)::int from public.pdf_import_rows), 0, 'employees cannot read import rows');
select tests.login_as('owner_b');
select is((select count(*)::int from public.pdf_import_rows), 0, 'other businesses cannot read import rows');
select throws_ok(
  format($$select public.confirm_pdf_import(%L)$$, tests.id('pdf_a1')),
  '42501', null, 'other businesses cannot confirm the import'
);
select tests.login_as('employee_a1');
select throws_ok(
  format($$select public.confirm_pdf_import(%L)$$, tests.id('pdf_a1')),
  '42501', null, 'employees cannot confirm imports'
);
select tests.login_as('manager_a1');
select is(
  (select count(*)::int from public.pdf_import_rows where import_id = tests.id('pdf_a1')),
  4, 'the location manager reads all rows of the import'
);

-- ---------------------------------------------------------------------------
-- Reviewing
-- ---------------------------------------------------------------------------
select throws_ok(
  format($$update public.pdf_import_rows set confidence = 1 where id = %L$$, tests.id('row0')),
  '42501', null, 'extraction confidence cannot be edited by the client'
);
select throws_ok(
  format($$update public.pdf_import_rows set review_status = 'imported' where id = %L$$, tests.id('row0')),
  '42501', null, 'rows cannot be marked imported directly'
);
select throws_ok(
  format($$select public.confirm_pdf_import(%L)$$, tests.id('pdf_a1')),
  '23514', 'every row must be approved or rejected before confirming',
  'pending rows block confirmation'
);

update public.pdf_import_rows set review_status = 'approved' where import_id = tests.id('pdf_a1');
select ok(
  (select edited_by = tests.id('manager_a1') from public.pdf_import_rows where id = tests.id('row0')),
  'the reviewer is recorded from the session'
);
select throws_ok(
  format($$select public.confirm_pdf_import(%L)$$, tests.id('pdf_a1')),
  '23514', 'approved rows still have errors',
  'an approved unmatched row blocks confirmation'
);
select is(
  (select count(*)::int from public.shifts where notes like 'Import:%'),
  0, 'a refused confirmation creates no shifts'
);

-- The manager picks a different employee, then the suggested one again.
update public.pdf_import_rows set matched_membership_id = null where id = tests.id('row1');
update public.pdf_import_rows set matched_membership_id = tests.id('m_employee_a1b')
where id = tests.id('row1');
select ok(
  (select not validation_errors @> '[{"code": "fuzzyName"}]'
   from public.pdf_import_rows where id = tests.id('row1')),
  'choosing the employee clears name doubts'
);
update public.pdf_import_rows set review_status = 'rejected' where id = tests.id('row2');

-- ---------------------------------------------------------------------------
-- Confirming
-- ---------------------------------------------------------------------------
select lives_ok(
  format($$select set_config('tests.result', public.confirm_pdf_import(%L)::text, true)$$, tests.id('pdf_a1')),
  'the reviewed import is confirmed'
);
select is(
  (select (r ->> 'created')::int || '/' || (r ->> 'duplicates')::int
   from (select current_setting('tests.result')::jsonb r) x),
  '2/1', 'two shifts are created and the existing one is not duplicated'
);
select is(
  (select status::text from public.schedules
   where location_id = tests.id('loc_a1') and week_start = '2026-12-21'),
  'draft', 'imported shifts go into a draft schedule, never a published one'
);
select results_eq(
  $$select starts_at, ends_at from public.shifts
    where id = (select created_shift_id from public.pdf_import_rows where id = tests.id('row1'))$$,
  $$values ('2026-12-22 21:00Z'::timestamptz, '2026-12-23 05:00Z'::timestamptz)$$,
  'overnight rows end on the next day in Vienna time'
);
select is(
  (select sum(extract(epoch from b.ends_at - b.starts_at) / 60)::int
   from public.shift_breaks b
   join public.pdf_import_rows r on r.created_shift_id = b.shift_id
   where r.id = tests.id('row0')),
  30, 'the break is created with the shift'
);
select results_eq(
  $$select review_status::text from public.pdf_import_rows
    where import_id = tests.id('pdf_a1') order by row_index$$,
  $$values ('imported'), ('imported'), ('rejected'), ('imported')$$,
  'row decisions are kept; rejected rows stay rejected'
);
select is(
  (select count(*)::int from public.shifts where membership_id = tests.id('m_employee_a1')
   and starts_at = '2026-12-01 07:00Z'),
  1, 'the duplicate row did not create a second shift'
);
select is(
  (select status::text from public.pdf_imports where id = tests.id('pdf_a1')),
  'completed', 'the import is completed'
);
select throws_ok(
  format($$select public.confirm_pdf_import(%L)$$, tests.id('pdf_a1')),
  '23505', null, 'an import cannot be confirmed twice'
);
select throws_ok(
  format($$update public.pdf_import_rows set start_time = '09:00' where id = %L$$, tests.id('row0')),
  '23514', null, 'imported rows are frozen'
);

-- ---------------------------------------------------------------------------
-- Changing a completed import
-- ---------------------------------------------------------------------------
select lives_ok(
  format($$update public.pdf_import_rows set review_status = 'approved',
           matched_membership_id = %L where id = %L$$, tests.id('m_employee_a1b'), tests.id('row2')),
  'a skipped row can be restored and edited after completion'
);
select is(
  public.confirm_pdf_import(tests.id('pdf_a1')) ->> 'created', '1',
  'confirming again imports only the restored row'
);
select tests.login_as('employee_a1');
select throws_ok(
  format($$select public.unschedule_pdf_import_row(%L)$$, tests.id('row0')),
  '42501', null, 'employees cannot remove imported shifts'
);
select tests.login_as('owner_b');
select throws_ok(
  format($$select public.unschedule_pdf_import_row(%L)$$, tests.id('row0')),
  '42501', null, 'other businesses cannot remove imported shifts'
);
select tests.login_as('manager_a1');
select is(
  public.unschedule_pdf_import_row(tests.id('row0')), 'deleted',
  'removing an imported draft shift deletes it'
);
select results_eq(
  format($$select review_status::text, created_shift_id from public.pdf_import_rows where id = %L$$,
    tests.id('row0')),
  $$values ('rejected', null::uuid)$$,
  'the row returns as skipped'
);
select is(
  public.unschedule_pdf_import_row(tests.id('row3')), 'none',
  'restoring a duplicate row leaves the existing shift alone'
);
select is(
  (select count(*)::int from public.shifts where membership_id = tests.id('m_employee_a1')
   and starts_at = '2026-12-01 07:00Z'),
  1, 'the pre-existing shift is intact'
);
select throws_ok(
  format($$select public.unschedule_pdf_import_row(%L)$$, tests.id('row0')),
  '23514', null, 'only imported rows can be removed'
);
select throws_ok(
  format($$select public.mark_pdf_import_file_deleted(%L)$$, tests.id('pdf_a1')),
  '23514', 'the file still exists', 'a deletion is not recorded while the file exists'
);
select tests.login_as('owner_b');
select throws_ok(
  format($$select public.mark_pdf_import_file_deleted(%L)$$, tests.id('pdf_a1')),
  '42501', null, 'other businesses cannot mark the file deleted'
);
select tests.login_as('manager_a1');
-- This import's fixture has no storage object left once the path points elsewhere.
select tests.logout();
update public.pdf_imports set storage_path = storage_path || '.gone' where id = tests.id('pdf_a1');
select tests.login_as('manager_a1');
select lives_ok(
  format($$select public.mark_pdf_import_file_deleted(%L)$$, tests.id('pdf_a1')),
  'the manager records the deleted file; the import and shifts stay'
);

-- ---------------------------------------------------------------------------
-- Atomicity
-- ---------------------------------------------------------------------------
select throws_ok(
  format($$select public.confirm_pdf_import(%L)$$, tests.id('pdf_a1_pub')),
  '23514', null, 'rows in a published week are refused'
);
select throws_ok(
  format($$select public.confirm_pdf_import(%L)$$, tests.id('pdf_a1_overlap')),
  '23P01', null, 'rows overlapping existing shifts are refused'
);
select is(
  (select count(*)::int from public.pdf_import_rows
   where import_id in (tests.id('pdf_a1_pub'), tests.id('pdf_a1_overlap')) and review_status = 'imported'),
  0, 'a refused confirmation imports nothing (all or nothing)'
);

-- ---------------------------------------------------------------------------
-- Published weeks, and deleting a completed import
-- ---------------------------------------------------------------------------
-- Only the row of the published week stays approved.
update public.pdf_import_rows set review_status = 'rejected'
 where import_id = tests.id('pdf_a1_pub') and id = tests.id('row_pub');
select is(
  public.confirm_pdf_import(tests.id('pdf_a1_pub'), true) ->> 'created', '1',
  'a manager can explicitly add imported shifts to a published week'
);
select is(
  (select status::text from public.schedules
   where location_id = tests.id('loc_a1') and week_start = '2026-12-07'),
  'published', 'the week stays published'
);
create temp table kept as
  select id from public.shifts
   where id in (select created_shift_id from public.pdf_import_rows
                where import_id = tests.id('pdf_a1_pub'));
select isnt_empty(
  format($$delete from public.pdf_imports where id = %L returning id$$, tests.id('pdf_a1_pub')),
  'a completed import can be deleted by its manager'
);
select is(
  (select count(*)::int from public.shifts where id in (select id from kept)), 1,
  'deleting the import leaves its shifts'
);

select * from finish();
rollback;
