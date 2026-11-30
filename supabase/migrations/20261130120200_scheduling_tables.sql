-- Scheduling, imports, notifications and audit tables.
--
-- Time rules:
--   * schedules.week_start is a LOCAL calendar date (the Monday of the week) in the
--     location's timezone (falls back to the business timezone, default Europe/Vienna).
--   * shifts and breaks store real instants as timestamptz (UTC). An overnight shift simply
--     ends on the next calendar day; the DST change is handled because instants are absolute.

-- ---------------------------------------------------------------------------
-- schedules: one per location and week
-- ---------------------------------------------------------------------------
create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  location_id uuid not null,
  week_start date not null,
  status public.schedule_status not null default 'draft',
  published_at timestamptz,
  published_by uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint schedules_location_fkey foreign key (business_id, location_id)
    references public.locations (business_id, id) on delete cascade,
  constraint schedules_location_week_key unique (location_id, week_start),
  constraint schedules_id_business_location_key unique (id, business_id, location_id),
  constraint schedules_week_start_is_monday check (extract(isodow from week_start) = 1),
  constraint schedules_draft_not_published check (status <> 'draft' or published_at is null),
  constraint schedules_published_has_timestamp check (status <> 'published' or published_at is not null)
);
comment on column public.schedules.week_start is 'Local Monday of the scheduled week (date, not timestamp).';

-- ---------------------------------------------------------------------------
-- shifts
-- ---------------------------------------------------------------------------
create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  location_id uuid not null,
  schedule_id uuid not null,
  membership_id uuid not null,
  position_id uuid,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  notes text check (char_length(notes) <= 1000),
  status public.shift_status not null default 'scheduled',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- business_id/location_id must match the schedule's.
  constraint shifts_schedule_fkey foreign key (schedule_id, business_id, location_id)
    references public.schedules (id, business_id, location_id) on delete cascade,
  -- The employee must belong to the same business.
  constraint shifts_membership_fkey foreign key (business_id, membership_id)
    references public.memberships (business_id, id) on delete cascade,
  constraint shifts_position_fkey foreign key (business_id, position_id)
    references public.positions (business_id, id) on delete set null (position_id),
  constraint shifts_id_business_key unique (id, business_id),
  constraint shifts_end_after_start check (ends_at > starts_at),
  constraint shifts_max_24_hours check (ends_at - starts_at <= interval '24 hours'),
  -- An employee cannot be in two places at once.
  constraint shifts_no_overlap_per_employee exclude using gist (
    membership_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status <> 'cancelled')
);

-- ---------------------------------------------------------------------------
-- shift_breaks
-- ---------------------------------------------------------------------------
create table public.shift_breaks (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null,
  business_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_paid boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shift_breaks_shift_fkey foreign key (shift_id, business_id)
    references public.shifts (id, business_id) on delete cascade,
  constraint shift_breaks_end_after_start check (ends_at > starts_at),
  constraint shift_breaks_no_overlap exclude using gist (
    shift_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  )
);

-- ---------------------------------------------------------------------------
-- pdf_imports: uploaded rosters and their processing results
-- ---------------------------------------------------------------------------
create table public.pdf_imports (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  location_id uuid not null,
  schedule_id uuid,
  storage_path text not null unique,
  original_filename text check (char_length(original_filename) <= 255),
  file_size_bytes integer check (file_size_bytes > 0 and file_size_bytes <= 20971520),
  status public.pdf_import_status not null default 'uploaded',
  extraction_method text check (extraction_method in ('text', 'ocr')),
  extraction_result jsonb,
  error_details jsonb,
  uploaded_by uuid references public.profiles (id) on delete set null,
  imported_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pdf_imports_location_fkey foreign key (business_id, location_id)
    references public.locations (business_id, id) on delete cascade,
  constraint pdf_imports_schedule_fkey foreign key (schedule_id, business_id, location_id)
    references public.schedules (id, business_id, location_id) on delete set null (schedule_id),
  -- Object path in the private bucket: <business_id>/<location_id>/<file>
  constraint pdf_imports_storage_path_scoped check (
    storage_path like business_id::text || '/' || location_id::text || '/%'
    and storage_path !~ '\.\.'
  ),
  constraint pdf_imports_failed_has_error check (status <> 'failed' or error_details is not null),
  constraint pdf_imports_completed_has_timestamp check (status <> 'completed' or imported_at is not null)
);
comment on column public.pdf_imports.created_at is 'Upload timestamp.';
comment on column public.pdf_imports.imported_at is 'When the extracted shifts were imported into a schedule.';

-- ---------------------------------------------------------------------------
-- notifications: per-user inbox; push delivery reads from here
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  recipient_id uuid not null,
  type public.notification_type not null,
  title text not null check (char_length(title) between 1 and 200),
  body text check (char_length(body) <= 2000),
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  -- Recipient must be a member of the business.
  constraint notifications_recipient_fkey foreign key (business_id, recipient_id)
    references public.memberships (business_id, user_id) on delete cascade
);

-- ---------------------------------------------------------------------------
-- audit_logs: append-only, written by triggers only
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  -- No FK on purpose: audit history must survive deletes of the audited rows.
  business_id uuid,
  actor_id uuid,
  action text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  table_name text not null,
  record_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes
-- ---------------------------------------------------------------------------
create index schedules_business_location_week_idx on public.schedules (business_id, location_id, week_start);
create index shifts_schedule_idx on public.shifts (schedule_id, business_id, location_id);
create index shifts_membership_starts_idx on public.shifts (membership_id, starts_at);
create index shifts_business_membership_idx on public.shifts (business_id, membership_id);
create index shifts_created_by_idx on public.shifts (created_by);
create index shifts_business_location_starts_idx on public.shifts (business_id, location_id, starts_at);
create index shifts_position_idx on public.shifts (business_id, position_id);
create index shift_breaks_shift_idx on public.shift_breaks (shift_id, business_id);
create index pdf_imports_business_location_created_idx on public.pdf_imports (business_id, location_id, created_at desc);
create index pdf_imports_schedule_idx on public.pdf_imports (schedule_id, business_id, location_id);
create index pdf_imports_uploaded_by_idx on public.pdf_imports (uploaded_by);
create index schedules_created_by_idx on public.schedules (created_by);
create index schedules_published_by_idx on public.schedules (published_by);
create index notifications_recipient_created_idx on public.notifications (recipient_id, created_at desc);
create index notifications_recipient_unread_idx on public.notifications (recipient_id) where read_at is null;
create index notifications_business_idx on public.notifications (business_id, recipient_id);
create index audit_logs_business_created_idx on public.audit_logs (business_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create trigger schedules_set_updated_at before update on public.schedules
  for each row execute function private.set_updated_at();
create trigger shifts_set_updated_at before update on public.shifts
  for each row execute function private.set_updated_at();
create trigger shift_breaks_set_updated_at before update on public.shift_breaks
  for each row execute function private.set_updated_at();
create trigger pdf_imports_set_updated_at before update on public.pdf_imports
  for each row execute function private.set_updated_at();
