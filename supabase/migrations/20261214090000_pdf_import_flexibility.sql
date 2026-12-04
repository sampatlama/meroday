-- PDF import flexibility:
--   * a completed import can be confirmed again for rows restored or edited afterwards,
--   * an imported row can be taken out of the schedule and reviewed again,
--   * the uploaded PDF can be deleted on its own; the import record and shifts stay.
-- No existing data is changed.

-- ---------------------------------------------------------------------------
-- confirm_pdf_import: also accepts completed imports (only approved rows are imported;
-- imported rows are never processed twice, identical shifts are never duplicated).
-- ---------------------------------------------------------------------------
create or replace function public.confirm_pdf_import(p_import_id uuid)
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
  if v_import.status not in ('needs_review', 'completed') then
    raise exception 'this import is not ready for confirmation' using errcode = '23514';
  end if;

  -- First confirmation: every row needs an explicit decision, so nothing (e.g. an unmatched
  -- name) is skipped silently. Later confirmations add only the rows approved since.
  if v_import.status = 'needs_review' and exists (select 1 from public.pdf_import_rows where import_id = p_import_id and review_status = 'pending') then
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
    if v_import.status = 'completed' then
      raise exception 'this import has already been confirmed' using errcode = '23505';
    end if;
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

-- ---------------------------------------------------------------------------
-- unschedule_pdf_import_row: removes the shift an imported row created (draft: deleted,
-- published: cancelled so the employee is told) and returns the row as skipped. A row
-- without a shift of its own (it already existed, or was deleted since) is only returned.
-- ---------------------------------------------------------------------------
create function public.unschedule_pdf_import_row(p_row_id uuid)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_row public.pdf_import_rows%rowtype;
  v_status public.schedule_status;
  v_outcome text := 'none';
begin
  select * into v_row from public.pdf_import_rows where id = p_row_id;
  if not found or not private.can_manage_location(v_row.business_id, v_row.location_id) then
    raise exception 'import row not found' using errcode = '42501';
  end if;
  -- Same lock order as confirm_pdf_import.
  perform 1 from public.pdf_imports where id = v_row.import_id for update;
  select * into v_row from public.pdf_import_rows where id = p_row_id for update;
  if v_row.review_status <> 'imported' then
    raise exception 'only imported rows can be removed from the schedule' using errcode = '23514';
  end if;

  if v_row.created_shift_id is not null then
    select sc.status into v_status
      from public.shifts s
      join public.schedules sc on sc.id = s.schedule_id
     where s.id = v_row.created_shift_id;
    if v_status = 'draft' then
      delete from public.shifts where id = v_row.created_shift_id;
      v_outcome := 'deleted';
    else
      -- Published: cancel. Archived: the shift trigger refuses the change.
      update public.shifts set status = 'cancelled'
       where id = v_row.created_shift_id and status <> 'cancelled';
      v_outcome := 'cancelled';
    end if;
  end if;

  update public.pdf_import_rows
     set review_status = 'rejected',
         created_shift_id = null,
         validation_errors = (
           select coalesce(jsonb_agg(e), '[]'::jsonb)
           from jsonb_array_elements(validation_errors) e
           where e ->> 'code' <> 'duplicateExisting'
         ),
         edited_at = now(),
         edited_by = (select auth.uid())
   where id = p_row_id;

  return v_outcome;
end;
$$;

revoke all on function public.unschedule_pdf_import_row(uuid) from public, anon;
grant execute on function public.unschedule_pdf_import_row(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- mark_pdf_import_file_deleted: records that a manager removed the original PDF. The file
-- itself is removed through the Storage API first (RLS-checked); this refuses to record a
-- deletion while the object still exists, so no file is ever orphaned.
-- ---------------------------------------------------------------------------
create function public.mark_pdf_import_file_deleted(p_import_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_import public.pdf_imports%rowtype;
begin
  select * into v_import from public.pdf_imports where id = p_import_id for update;
  if not found or not private.can_manage_location(v_import.business_id, v_import.location_id) then
    raise exception 'import not found' using errcode = '42501';
  end if;
  if v_import.status not in ('needs_review', 'completed') then
    raise exception 'the file of an unprocessed import cannot be deleted on its own'
      using errcode = '23514';
  end if;
  if exists (
    select 1 from storage.objects
    where bucket_id = 'roster-imports' and name = v_import.storage_path
  ) then
    raise exception 'the file still exists' using errcode = '23514';
  end if;
  update public.pdf_imports set file_deleted_at = coalesce(file_deleted_at, now())
   where id = p_import_id;
end;
$$;

revoke all on function public.mark_pdf_import_file_deleted(uuid) from public, anon;
grant execute on function public.mark_pdf_import_file_deleted(uuid) to authenticated;
