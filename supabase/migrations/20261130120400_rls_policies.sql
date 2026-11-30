-- Row Level Security and table privileges.
--
-- Two layers:
--   1. GRANTs decide which operations/columns a client role may touch at all
--      (e.g. clients can never write business_id after insert, or set published_at).
--   2. RLS policies decide which ROWS those operations apply to.
--
-- `anon` gets no table access. `authenticated` gets only what is granted below.
-- `service_role` (backend only, never shipped in the app) bypasses RLS.

-- ---------------------------------------------------------------------------
-- Reset privileges
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- Future tables must opt in explicitly too.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon;

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.businesses enable row level security;
alter table public.locations enable row level security;
alter table public.memberships enable row level security;
alter table public.departments enable row level security;
alter table public.positions enable row level security;
alter table public.employee_details enable row level security;
alter table public.invitations enable row level security;
alter table public.schedules enable row level security;
alter table public.shifts enable row level security;
alter table public.shift_breaks enable row level security;
alter table public.pdf_imports enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- ===========================================================================
-- profiles
-- ===========================================================================
grant select on public.profiles to authenticated;
grant update (full_name, preferred_locale) on public.profiles to authenticated;

create policy "profiles: visible to self and business colleagues"
  on public.profiles for select to authenticated
  using (private.can_view_profile(id));

create policy "profiles: users update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ===========================================================================
-- businesses (created only through public.create_business)
-- ===========================================================================
grant select on public.businesses to authenticated;
grant update (name, country_code, timezone) on public.businesses to authenticated;

create policy "businesses: members can read"
  on public.businesses for select to authenticated
  using (private.is_member(id));

create policy "businesses: owners can update"
  on public.businesses for update to authenticated
  using (private.is_owner(id))
  with check (private.is_owner(id));

-- ===========================================================================
-- locations
-- ===========================================================================
grant select, delete on public.locations to authenticated;
grant insert (business_id, name, address, timezone, is_active) on public.locations to authenticated;
grant update (name, address, timezone, is_active) on public.locations to authenticated;

create policy "locations: members can read"
  on public.locations for select to authenticated
  using (private.is_member(business_id));

create policy "locations: owners can create"
  on public.locations for insert to authenticated
  with check (private.is_owner(business_id));

create policy "locations: owners can update"
  on public.locations for update to authenticated
  using (private.is_owner(business_id))
  with check (private.is_owner(business_id));

create policy "locations: owners can delete"
  on public.locations for delete to authenticated
  using (private.is_owner(business_id));

-- ===========================================================================
-- memberships (created only by create_business / accept_invitation; never deleted
-- by clients: deactivate with status = 'inactive')
-- ===========================================================================
grant select on public.memberships to authenticated;
grant update (role, status, location_id) on public.memberships to authenticated;

create policy "memberships: own, or all in business for owners and managers"
  on public.memberships for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.has_role(business_id, array['owner', 'manager']::public.membership_role[])
  );

create policy "memberships: owners can update"
  on public.memberships for update to authenticated
  using (private.is_owner(business_id))
  with check (private.is_owner(business_id));

-- ===========================================================================
-- departments and positions (business catalogues)
-- ===========================================================================
grant select, delete on public.departments to authenticated;
grant insert (business_id, name) on public.departments to authenticated;
grant update (name) on public.departments to authenticated;

create policy "departments: members can read"
  on public.departments for select to authenticated
  using (private.is_member(business_id));
create policy "departments: owners can create"
  on public.departments for insert to authenticated
  with check (private.is_owner(business_id));
create policy "departments: owners can update"
  on public.departments for update to authenticated
  using (private.is_owner(business_id)) with check (private.is_owner(business_id));
create policy "departments: owners can delete"
  on public.departments for delete to authenticated
  using (private.is_owner(business_id));

grant select, delete on public.positions to authenticated;
grant insert (business_id, department_id, name, color) on public.positions to authenticated;
grant update (department_id, name, color) on public.positions to authenticated;

create policy "positions: members can read"
  on public.positions for select to authenticated
  using (private.is_member(business_id));
create policy "positions: owners can create"
  on public.positions for insert to authenticated
  with check (private.is_owner(business_id));
create policy "positions: owners can update"
  on public.positions for update to authenticated
  using (private.is_owner(business_id)) with check (private.is_owner(business_id));
create policy "positions: owners can delete"
  on public.positions for delete to authenticated
  using (private.is_owner(business_id));

-- ===========================================================================
-- employee_details
-- ===========================================================================
grant select, delete on public.employee_details to authenticated;
grant insert (
  membership_id, business_id, employee_number, department_id, default_position_id,
  contracted_weekly_minutes, employment_type, start_date, end_date, phone
) on public.employee_details to authenticated;
grant update (
  employee_number, department_id, default_position_id,
  contracted_weekly_minutes, employment_type, start_date, end_date, phone
) on public.employee_details to authenticated;

create policy "employee_details: own, or managed by owner/manager in scope"
  on public.employee_details for select to authenticated
  using (
    private.is_own_membership(membership_id)
    or private.can_manage_membership(membership_id)
  );
create policy "employee_details: owner/manager in scope can create"
  on public.employee_details for insert to authenticated
  with check (private.can_manage_membership(membership_id));
create policy "employee_details: owner/manager in scope can update"
  on public.employee_details for update to authenticated
  using (private.can_manage_membership(membership_id))
  with check (private.can_manage_membership(membership_id));
create policy "employee_details: owner/manager in scope can delete"
  on public.employee_details for delete to authenticated
  using (private.can_manage_membership(membership_id));

-- ===========================================================================
-- invitations (written only through RPCs; token_hash is never readable)
-- ===========================================================================
grant select (
  id, business_id, location_id, email, role, status, invited_by,
  expires_at, accepted_by, accepted_at, revoked_at, created_at
) on public.invitations to authenticated;

create policy "invitations: visible to those who may manage them"
  on public.invitations for select to authenticated
  using (private.can_manage_invitation(business_id, role, location_id));

-- ===========================================================================
-- schedules
-- ===========================================================================
grant select, delete on public.schedules to authenticated;
grant insert (business_id, location_id, week_start) on public.schedules to authenticated;
grant update (status) on public.schedules to authenticated;

create policy "schedules: managers in scope see all, members see released"
  on public.schedules for select to authenticated
  using (
    private.can_manage_location(business_id, location_id)
    or (status in ('published', 'archived') and private.is_member(business_id))
  );
create policy "schedules: managers in scope can create"
  on public.schedules for insert to authenticated
  with check (private.can_manage_location(business_id, location_id));
create policy "schedules: managers in scope can update"
  on public.schedules for update to authenticated
  using (private.can_manage_location(business_id, location_id))
  with check (private.can_manage_location(business_id, location_id));
create policy "schedules: managers in scope can delete drafts"
  on public.schedules for delete to authenticated
  using (status = 'draft' and private.can_manage_location(business_id, location_id));

-- ===========================================================================
-- shifts
-- ===========================================================================
grant select, delete on public.shifts to authenticated;
grant insert (
  business_id, location_id, schedule_id, membership_id, position_id,
  starts_at, ends_at, notes, status
) on public.shifts to authenticated;
grant update (membership_id, position_id, starts_at, ends_at, notes, status)
  on public.shifts to authenticated;

create policy "shifts: managers in scope, or own shifts in released schedules"
  on public.shifts for select to authenticated
  using (
    private.can_manage_location(business_id, location_id)
    or (private.is_own_membership(membership_id) and private.schedule_is_released(schedule_id))
  );
create policy "shifts: managers in scope can create"
  on public.shifts for insert to authenticated
  with check (private.can_manage_location(business_id, location_id));
create policy "shifts: managers in scope can update"
  on public.shifts for update to authenticated
  using (private.can_manage_location(business_id, location_id))
  with check (private.can_manage_location(business_id, location_id));
create policy "shifts: managers in scope can delete"
  on public.shifts for delete to authenticated
  using (private.can_manage_location(business_id, location_id));

-- ===========================================================================
-- shift_breaks (visibility follows the parent shift)
-- ===========================================================================
grant select, delete on public.shift_breaks to authenticated;
grant insert (shift_id, business_id, starts_at, ends_at, is_paid) on public.shift_breaks to authenticated;
grant update (starts_at, ends_at, is_paid) on public.shift_breaks to authenticated;

create policy "shift_breaks: visible when the shift is visible"
  on public.shift_breaks for select to authenticated
  using (exists (select 1 from public.shifts s where s.id = shift_id));
create policy "shift_breaks: managers in scope can create"
  on public.shift_breaks for insert to authenticated
  with check (private.can_manage_shift(shift_id));
create policy "shift_breaks: managers in scope can update"
  on public.shift_breaks for update to authenticated
  using (private.can_manage_shift(shift_id))
  with check (private.can_manage_shift(shift_id));
create policy "shift_breaks: managers in scope can delete"
  on public.shift_breaks for delete to authenticated
  using (private.can_manage_shift(shift_id));

-- ===========================================================================
-- pdf_imports (processing fields are written by the backend with service_role)
-- ===========================================================================
grant select, delete on public.pdf_imports to authenticated;
grant insert (business_id, location_id, schedule_id, storage_path, original_filename, file_size_bytes)
  on public.pdf_imports to authenticated;
grant update (schedule_id) on public.pdf_imports to authenticated;

create policy "pdf_imports: managers in scope can read"
  on public.pdf_imports for select to authenticated
  using (private.can_manage_location(business_id, location_id));
create policy "pdf_imports: managers in scope can create"
  on public.pdf_imports for insert to authenticated
  with check (private.can_manage_location(business_id, location_id));
create policy "pdf_imports: managers in scope can update"
  on public.pdf_imports for update to authenticated
  using (private.can_manage_location(business_id, location_id))
  with check (private.can_manage_location(business_id, location_id));
create policy "pdf_imports: managers in scope can delete"
  on public.pdf_imports for delete to authenticated
  using (private.can_manage_location(business_id, location_id));

-- Clients must not forge an uploader.
create function private.set_pdf_import_uploader()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.is_end_user_request() then
    new.uploaded_by := (select auth.uid());
  end if;
  return new;
end;
$$;
create trigger pdf_imports_set_uploader
  before insert on public.pdf_imports
  for each row execute function private.set_pdf_import_uploader();

-- ===========================================================================
-- notifications (created by triggers/backend; users can only mark their own as read)
-- ===========================================================================
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy "notifications: recipients read their own"
  on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()));
create policy "notifications: recipients mark their own as read"
  on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid()))
  with check (recipient_id = (select auth.uid()));

-- ===========================================================================
-- audit_logs (append-only via triggers; owners can read their business's log)
-- ===========================================================================
grant select on public.audit_logs to authenticated;

create policy "audit_logs: owners read their business log"
  on public.audit_logs for select to authenticated
  using (business_id is not null and private.is_owner(business_id));
