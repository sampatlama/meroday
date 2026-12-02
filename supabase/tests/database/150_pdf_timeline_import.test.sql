-- Timeline PDF import: row metadata (server-only), editable break position with a
-- break-inside-shift check, and per-location roster name aliases (RLS, learning on import).
begin;
\ir ../helpers/fixtures.psql

select plan(19);

update public.pdf_imports set status = 'needs_review' where id = tests.id('pdf_a1');

-- Rows as the Edge Function writes them (service role, before any login).
with x as (
  insert into public.pdf_import_rows (
    import_id, business_id, location_id, row_index, extracted_name, matched_membership_id,
    shift_date, start_time, end_time, break_minutes, break_start, break_end, confidence, metadata)
  select i.id, i.business_id, i.location_id, 0, 'Sam', null,
         '2026-12-21', '07:30', '16:30', 30, '14:00', '14:30', 0.5,
         '{"importer": "pdf-timeline", "color": "#ffff00", "printedHours": 8.5, "autoMatchedMembershipId": null}'
  from public.pdf_imports i where i.id = tests.id('pdf_a1')
  returning id
) select tests.put('trow0', id) from x;

with x as (
  insert into public.pdf_import_rows (
    import_id, business_id, location_id, row_index, extracted_name, matched_membership_id,
    shift_date, start_time, end_time, break_minutes, confidence, metadata)
  select i.id, i.business_id, i.location_id, 1, 'Employee A1', tests.id('m_employee_a1'),
         '2026-12-22', '12:00', '16:00', 0, 0.9,
         jsonb_build_object('importer', 'pdf-timeline', 'autoMatchedMembershipId', tests.id('m_employee_a1'))
  from public.pdf_imports i where i.id = tests.id('pdf_a1')
  returning id
) select tests.put('trow1', id) from x;

select is(
  (select metadata ->> 'color' from public.pdf_import_rows where id = tests.id('trow0')),
  '#ffff00', 'metadata is stored with the row');

select throws_ok(
  format($$insert into public.pdf_import_rows (import_id, business_id, location_id, row_index, confidence, metadata)
           select id, business_id, location_id, 9, 0.5, '[]'::jsonb from public.pdf_imports where id = %L$$,
         tests.id('pdf_a1')),
  '23514', null, 'metadata must be a JSON object');

-- ---------------------------------------------------------------------------
-- Manager review of break position
select tests.login_as('manager_a1');

select lives_ok(
  format($$update public.pdf_import_rows set break_start = '15:00' where id = %L$$, tests.id('trow0')),
  'managers can move the break');
select is(
  (select break_end from public.pdf_import_rows where id = tests.id('trow0')),
  '15:30'::time, 'break_end follows break_start + minutes');
select ok(
  not exists (select 1 from public.pdf_import_rows r, jsonb_array_elements(r.validation_errors) e
              where r.id = tests.id('trow0') and e ->> 'code' = 'breakOutsideShift'),
  'a break inside the shift is fine');

update public.pdf_import_rows set break_start = '16:15' where id = tests.id('trow0');
select ok(
  exists (select 1 from public.pdf_import_rows r, jsonb_array_elements(r.validation_errors) e
          where r.id = tests.id('trow0') and e ->> 'code' = 'breakOutsideShift' and e ->> 'severity' = 'error'),
  'a break reaching past the shift end is a blocking error');

update public.pdf_import_rows set break_start = null where id = tests.id('trow0');
select ok(
  not exists (select 1 from public.pdf_import_rows r, jsonb_array_elements(r.validation_errors) e
              where r.id = tests.id('trow0') and e ->> 'code' = 'breakOutsideShift')
  and (select break_end is null from public.pdf_import_rows where id = tests.id('trow0')),
  'clearing the break position clears the error and the end');

select throws_ok(
  format($$update public.pdf_import_rows set metadata = '{}' where id = %L$$, tests.id('trow0')),
  '42501', null, 'managers cannot rewrite extraction metadata');

-- ---------------------------------------------------------------------------
-- Aliases: RLS
select lives_ok(
  format($$insert into public.roster_name_aliases (business_id, location_id, alias, ignored, created_by)
           values (%L, %L, 'Arash Philipp', true, %L)$$,
         tests.id('business_a'), tests.id('loc_a1'), tests.id('manager_a1')),
  'a manager can ignore a label for their location');
select throws_ok(
  format($$insert into public.roster_name_aliases (business_id, location_id, alias, ignored, created_by)
           values (%L, %L, 'arash philipp ', true, %L)$$,
         tests.id('business_a'), tests.id('loc_a1'), tests.id('manager_a1')),
  '23505', null, 'aliases are unique per location regardless of case and spaces');
select throws_ok(
  format($$insert into public.roster_name_aliases (business_id, location_id, alias, ignored, created_by)
           values (%L, %L, 'Boss', true, %L)$$,
         tests.id('business_a'), tests.id('loc_a2'), tests.id('manager_a1')),
  '42501', null, 'a manager cannot add aliases for another location');
select throws_ok(
  format($$insert into public.roster_name_aliases (business_id, location_id, alias, membership_id, ignored, source, created_by)
           values (%L, %L, 'Sam', %L, false, 'learned', %L)$$,
         tests.id('business_a'), tests.id('loc_a1'), tests.id('m_employee_a1b'), tests.id('manager_a1')),
  '42501', null, 'clients cannot write learned aliases');
select throws_ok(
  format($$insert into public.roster_name_aliases (business_id, location_id, alias, ignored, created_by)
           values (%L, %L, 'Nobody', false, %L)$$,
         tests.id('business_a'), tests.id('loc_a1'), tests.id('manager_a1')),
  '23514', null, 'an alias either names a member or is ignored');

select tests.login_as('employee_a1');
select is((select count(*)::int from public.roster_name_aliases), 0, 'employees cannot see aliases');
select tests.login_as('owner_b');
select is((select count(*)::int from public.roster_name_aliases), 0, 'other businesses cannot see aliases');

-- ---------------------------------------------------------------------------
-- Learning on confirmation: only a manager's correction becomes an alias.
select tests.login_as('manager_a1');
update public.pdf_import_rows
   set matched_membership_id = tests.id('m_employee_a1b'), break_start = '14:00', review_status = 'approved'
 where id = tests.id('trow0');
update public.pdf_import_rows set review_status = 'approved' where id = tests.id('trow1');
-- Rows of the base fixture import that are not part of this test are skipped.
update public.pdf_import_rows set review_status = 'rejected'
 where import_id = tests.id('pdf_a1') and id not in (tests.id('trow0'), tests.id('trow1'));

select lives_ok(
  format($$select public.confirm_pdf_import(%L)$$, tests.id('pdf_a1')),
  'confirmation still works with timeline rows');
select is(
  (select membership_id from public.roster_name_aliases where lower(alias) = 'sam'),
  tests.id('m_employee_a1b'), 'a corrected name is learned as an alias');
select is(
  (select source from public.roster_name_aliases where lower(alias) = 'sam'),
  'learned', 'learned aliases are marked as such');
select ok(
  not exists (select 1 from public.roster_name_aliases where lower(alias) = 'employee a1'),
  'automatic matches are not learned');

select * from finish();
rollback;
