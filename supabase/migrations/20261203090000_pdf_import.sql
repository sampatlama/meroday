-- PDF roster import: extracted rows for review, duplicate detection, retention and an
-- atomic confirmation that creates DRAFT shifts only.
--
-- Processing is done by the `process-pdf-import` Edge Function with the service role
-- (server-side only). Clients can read results and edit review fields; they can never
-- write processing results, confidence or the imported state.

-- ---------------------------------------------------------------------------
-- Retention policy per business
-- ---------------------------------------------------------------------------
alter table public.businesses
  add column pdf_retention_days integer not null default 365
    check (pdf_retention_days between 30 and 3650);
comment on column public.businesses.pdf_retention_days is
  'How long uploaded roster PDFs are kept before the file is purged (the import record stays).';
grant update (pdf_retention_days) on public.businesses to authenticated;

-- ---------------------------------------------------------------------------
-- pdf_imports: processing metadata
-- ---------------------------------------------------------------------------
alter table public.pdf_imports
  add column file_sha256 text check (file_sha256 ~ '^[0-9a-f]{64}$'),
  add column page_count integer check (page_count between 1 and 50),
  add column week_start date check (week_start is null or extract(isodow from week_start) = 1),
  add column confidence numeric(4, 3) check (confidence between 0 and 1),
  add column processed_at timestamptz,
  add column confirmed_by uuid references public.profiles (id) on delete set null,
  add column retain_until timestamptz,
  add column file_deleted_at timestamptz,
  add constraint pdf_imports_id_business_location_key unique (id, business_id, location_id);

comment on column public.pdf_imports.file_sha256 is 'SHA-256 of the uploaded file, computed by the server.';
comment on column public.pdf_imports.confidence is 'Overall extraction confidence 0–1 (mean of row confidences).';
comment on column public.pdf_imports.retain_until is 'The original PDF is purged after this time.';

-- The same file can be imported once per location (failed attempts do not count).
create unique index pdf_imports_one_per_file
  on public.pdf_imports (location_id, file_sha256)
  where file_sha256 is not null and status in ('processing', 'needs_review', 'completed');

create index pdf_imports_retention_idx on public.pdf_imports (retain_until)
  where file_deleted_at is null;
create index pdf_imports_confirmed_by_idx on public.pdf_imports (confirmed_by);

-- Retention deadline from the business policy at upload time.
create function private.set_pdf_import_retention()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  select now() + make_interval(days => b.pdf_retention_days)
    into new.retain_until
    from public.businesses b
   where b.id = new.business_id;
  return new;
end;
$$;

create trigger pdf_imports_set_retention
  before insert on public.pdf_imports
  for each row execute function private.set_pdf_import_retention();

-- Completed imports keep their record and file; only unfinished ones may be deleted.
drop policy "pdf_imports: managers in scope can delete" on public.pdf_imports;
create policy "pdf_imports: managers in scope can delete unfinished imports"
  on public.pdf_imports for delete to authenticated
  using (status <> 'completed' and private.can_manage_location(business_id, location_id));

-- ---------------------------------------------------------------------------
-- pdf_import_rows: one extracted shift per row, reviewed by a manager
-- ---------------------------------------------------------------------------
create type public.import_row_status as enum ('pending', 'approved', 'rejected', 'imported');

create table public.pdf_import_rows (
  id uuid primary key default gen_random_uuid(),
  import_id uuid not null,
  business_id uuid not null,
  location_id uuid not null,
  row_index integer not null check (row_index >= 0),
  page integer not null default 1 check (page >= 1),
  source_text text check (char_length(source_text) <= 2000),
  extracted_name text check (char_length(extracted_name) <= 200),
  matched_membership_id uuid,
  match_candidates jsonb not null default '[]'::jsonb
    check (jsonb_typeof(match_candidates) = 'array'),
  shift_date date,
  start_time time,
  end_time time,
  break_minutes integer check (break_minutes between 0 and 600),
  break_start time,
  break_end time,
  confidence numeric(4, 3) not null check (confidence between 0 and 1),
  review_status public.import_row_status not null default 'pending',
  validation_errors jsonb not null default '[]'::jsonb
    check (jsonb_typeof(validation_errors) = 'array'),
  created_shift_id uuid unique references public.shifts (id) on delete set null,
  edited_at timestamptz,
  edited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pdf_import_rows_import_fkey foreign key (import_id, business_id, location_id)
    references public.pdf_imports (id, business_id, location_id) on delete cascade,
  constraint pdf_import_rows_membership_fkey foreign key (business_id, matched_membership_id)
    references public.memberships (business_id, id) on delete set null (matched_membership_id),
  constraint pdf_import_rows_import_row_key unique (import_id, row_index),
  constraint pdf_import_rows_break_pair check ((break_start is null) = (break_end is null))
);
comment on column public.pdf_import_rows.confidence is 'Extraction confidence 0–1 (text quality × parse certainty × name match).';
comment on column public.pdf_import_rows.validation_errors is
  '[{"code": "...", "severity": "error"|"warning"}]. Blocking codes are recomputed by trigger on every change.';

create index pdf_import_rows_import_idx on public.pdf_import_rows (import_id, row_index);
create index pdf_import_rows_membership_idx on public.pdf_import_rows (business_id, matched_membership_id);
create index pdf_import_rows_edited_by_idx on public.pdf_import_rows (edited_by);
create index pdf_import_rows_location_idx on public.pdf_import_rows (import_id, business_id, location_id);

create trigger pdf_import_rows_set_updated_at before update on public.pdf_import_rows
  for each row execute function private.set_updated_at();
create trigger pdf_import_rows_audit after insert or update or delete on public.pdf_import_rows
  for each row execute function private.audit_row();

-- Recomputes the blocking problems of a row (never trusting stored or extracted values)
-- and guards review rules for client edits.
create function private.validate_import_row()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_structural constant text[] := array[
    'unmatchedEmployee', 'missingDate', 'missingStart', 'missingEnd', 'zeroLength', 'breakTooLong'
  ];
  v_errors jsonb := '[]'::jsonb;
  v_span integer;
begin
  if tg_op = 'UPDATE' and current_user = 'authenticated' then
    if old.review_status = 'imported' then
      raise exception 'imported rows cannot be changed' using errcode = '23514';
    end if;
    if new.review_status = 'imported' then
      raise exception 'rows are imported only by confirming the import' using errcode = '42501';
    end if;
    new.edited_at := now();
    new.edited_by := (select auth.uid());
    -- A manager's explicit choice resolves extraction doubts about the name.
    if new.matched_membership_id is distinct from old.matched_membership_id then
      new.validation_errors := (
        select coalesce(jsonb_agg(e), '[]'::jsonb)
        from jsonb_array_elements(new.validation_errors) e
        where e ->> 'code' not in ('ambiguousName', 'fuzzyName')
      );
    end if;
  end if;

  if new.matched_membership_id is null then
    v_errors := v_errors || '[{"code": "unmatchedEmployee", "severity": "error"}]';
  end if;
  if new.shift_date is null then
    v_errors := v_errors || '[{"code": "missingDate", "severity": "error"}]';
  end if;
  if new.start_time is null then
    v_errors := v_errors || '[{"code": "missingStart", "severity": "error"}]';
  end if;
  if new.end_time is null then
    v_errors := v_errors || '[{"code": "missingEnd", "severity": "error"}]';
  end if;
  if new.start_time is not null and new.end_time is not null then
    if new.start_time = new.end_time then
      v_errors := v_errors || '[{"code": "zeroLength", "severity": "error"}]';
    else
      v_span := (extract(epoch from (new.end_time - new.start_time)) / 60)::integer;
      if v_span <= 0 then
        v_span := v_span + 24 * 60; -- overnight
      end if;
      if coalesce(new.break_minutes, 0) >= v_span then
        v_errors := v_errors || '[{"code": "breakTooLong", "severity": "error"}]';
      end if;
    end if;
  end if;

  new.validation_errors := v_errors || (
    select coalesce(jsonb_agg(e), '[]'::jsonb)
    from jsonb_array_elements(new.validation_errors) e
    where not (e ->> 'code' = any (v_structural))
  );
  return new;
end;
$$;

create trigger pdf_import_rows_validate
  before insert or update on public.pdf_import_rows
  for each row execute function private.validate_import_row();

alter table public.pdf_import_rows enable row level security;
revoke all on public.pdf_import_rows from anon, authenticated;
grant select on public.pdf_import_rows to authenticated;
grant update (
  matched_membership_id, shift_date, start_time, end_time, break_minutes, review_status
) on public.pdf_import_rows to authenticated;

create policy "pdf_import_rows: managers in scope can read"
  on public.pdf_import_rows for select to authenticated
  using (private.can_manage_location(business_id, location_id));
create policy "pdf_import_rows: managers in scope can review"
  on public.pdf_import_rows for update to authenticated
  using (private.can_manage_location(business_id, location_id))
  with check (private.can_manage_location(business_id, location_id));

-- ---------------------------------------------------------------------------
-- confirm_pdf_import: atomic conversion of approved rows into DRAFT shifts
-- ---------------------------------------------------------------------------
create function public.confirm_pdf_import(p_import_id uuid)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_import public.pdf_imports%rowtype;
  v_tz text;
  v_row public.pdf_import_rows%rowtype;
  v_week date;
  v_schedule public.schedules%rowtype;
  v_starts timestamptz;
  v_ends timestamptz;
  v_shift_id uuid;
  v_break_start timestamptz;
  v_created integer := 0;
  v_duplicates integer := 0;
  v_schedules uuid[] := '{}'::uuid[];
  v_file text;
begin
  select * into v_import from public.pdf_imports where id = p_import_id for update;
  if not found or not private.can_manage_location(v_import.business_id, v_import.location_id) then
    raise exception 'import not found' using errcode = '42501';
  end if;
  if v_import.status = 'completed' then
    raise exception 'this import has already been confirmed' using errcode = '23505';
  end if;
  if v_import.status <> 'needs_review' then
    raise exception 'this import is not ready for confirmation' using errcode = '23514';
  end if;

  -- Every row needs an explicit decision: nothing (e.g. an unmatched name) is skipped silently.
  if exists (select 1 from public.pdf_import_rows where import_id = p_import_id and review_status = 'pending') then
    raise exception 'every row must be approved or rejected before confirming' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.pdf_import_rows r
    where r.import_id = p_import_id and r.review_status = 'approved'
      and exists (select 1 from jsonb_array_elements(r.validation_errors) e where e ->> 'severity' = 'error')
  ) then
    raise exception 'approved rows still have errors' using errcode = '23514';
  end if;
  if not exists (select 1 from public.pdf_import_rows where import_id = p_import_id and review_status = 'approved') then
    raise exception 'no approved rows to import' using errcode = '23514';
  end if;

  v_tz := private.location_timezone(v_import.location_id);
  v_file := coalesce(v_import.original_filename, 'PDF');

  for v_row in
    select * from public.pdf_import_rows
    where import_id = p_import_id and review_status = 'approved'
    order by shift_date, start_time, row_index
  loop
    -- Draft schedule of the row's week (created if missing; published weeks are refused).
    v_week := v_row.shift_date - (extract(isodow from v_row.shift_date)::integer - 1);
    select * into v_schedule from public.schedules
     where location_id = v_import.location_id and week_start = v_week
     for update;
    if not found then
      insert into public.schedules (business_id, location_id, week_start)
      values (v_import.business_id, v_import.location_id, v_week)
      returning * into v_schedule;
    elsif v_schedule.status <> 'draft' then
      raise exception 'the schedule for the week of % is already published; imported shifts must go into a draft', v_week
        using errcode = '23514';
    end if;
    if not v_schedule.id = any (v_schedules) then
      v_schedules := v_schedules || v_schedule.id;
    end if;

    v_starts := (v_row.shift_date + v_row.start_time) at time zone v_tz;
    v_ends := (v_row.shift_date + case when v_row.end_time <= v_row.start_time then 1 else 0 end
               + v_row.end_time) at time zone v_tz;

    -- Same shift already exists (e.g. entered by hand or imported before): do not duplicate.
    select id into v_shift_id from public.shifts
     where schedule_id = v_schedule.id
       and membership_id = v_row.matched_membership_id
       and starts_at = v_starts and ends_at = v_ends
       and status = 'scheduled';
    if found then
      update public.pdf_import_rows
         set review_status = 'imported',
             validation_errors = validation_errors || '[{"code": "duplicateExisting", "severity": "warning"}]'
       where id = v_row.id;
      v_duplicates := v_duplicates + 1;
      continue;
    end if;

    if exists (
      select 1 from public.shifts s
      where s.membership_id = v_row.matched_membership_id and s.status = 'scheduled'
        and tstzrange(s.starts_at, s.ends_at, '[)') && tstzrange(v_starts, v_ends, '[)')
    ) then
      raise exception 'row %: overlaps an existing shift of this employee', v_row.row_index + 1
        using errcode = '23P01';
    end if;

    insert into public.shifts (business_id, location_id, schedule_id, membership_id, starts_at, ends_at, notes)
    values (v_import.business_id, v_import.location_id, v_schedule.id, v_row.matched_membership_id,
            v_starts, v_ends, 'Import: ' || v_file)
    returning id into v_shift_id;

    if coalesce(v_row.break_minutes, 0) > 0 then
      v_break_start := case
        when v_row.break_start is not null then
          (v_row.shift_date + case when v_row.break_start < v_row.start_time then 1 else 0 end
           + v_row.break_start) at time zone v_tz
        else v_starts + ((v_ends - v_starts) - make_interval(mins => v_row.break_minutes)) / 2
      end;
      insert into public.shift_breaks (shift_id, business_id, starts_at, ends_at, is_paid)
      values (v_shift_id, v_import.business_id, v_break_start,
              v_break_start + make_interval(mins => v_row.break_minutes), false);
    end if;

    update public.pdf_import_rows
       set review_status = 'imported', created_shift_id = v_shift_id
     where id = v_row.id;
    v_created := v_created + 1;
  end loop;

  update public.pdf_imports
     set status = 'completed',
         imported_at = now(),
         confirmed_by = (select auth.uid()),
         schedule_id = case when array_length(v_schedules, 1) = 1 then v_schedules[1] else schedule_id end
   where id = p_import_id;

  return jsonb_build_object(
    'created', v_created,
    'duplicates', v_duplicates,
    'schedule_ids', to_jsonb(v_schedules)
  );
end;
$$;

revoke all on function public.confirm_pdf_import(uuid) from public, anon;
grant execute on function public.confirm_pdf_import(uuid) to authenticated;
