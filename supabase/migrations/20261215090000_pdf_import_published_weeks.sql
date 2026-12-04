-- PDF import:
--   * shifts can be added to an already published week, only when the manager says so
--     explicitly; the employees concerned are notified by the existing shift trigger,
--   * a completed import record can be deleted (its shifts stay), so the same file can be
--     uploaded and read afresh.
-- No existing data is changed.

drop function public.confirm_pdf_import(uuid);

create function public.confirm_pdf_import(p_import_id uuid, p_allow_published boolean default false)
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
    elsif v_schedule.status = 'archived' then
      raise exception 'shifts of an archived schedule cannot be changed' using errcode = '23514';
    elsif v_schedule.status = 'published' and not coalesce(p_allow_published, false) then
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

revoke all on function public.confirm_pdf_import(uuid, boolean) from public, anon;
grant execute on function public.confirm_pdf_import(uuid, boolean) to authenticated;

drop policy "pdf_imports: managers in scope can delete unfinished imports" on public.pdf_imports;
create policy "pdf_imports: managers in scope can delete"
  on public.pdf_imports for delete to authenticated
  using (private.can_manage_location(business_id, location_id));
