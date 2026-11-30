-- Meroday database foundation: extensions, enum types and the private helper schema.
--
-- Conventions used by all migrations:
--   * Every business-owned table has `business_id` and Row Level Security.
--   * Actual instants are `timestamptz` (stored in UTC). Local calendar days are `date`.
--   * Helper functions live in the `private` schema, which is NOT exposed through the API.
--   * SECURITY DEFINER functions always set `search_path = ''` and schema-qualify everything.

-- btree_gist lets exclusion constraints combine `=` on uuid with `&&` on time ranges
-- (used to prevent overlapping shifts and breaks).
create extension if not exists btree_gist with schema extensions;
-- pgcrypto (gen_random_bytes, digest) is preinstalled by Supabase in `extensions`.
create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enum types
-- ---------------------------------------------------------------------------
create type public.membership_role as enum ('owner', 'manager', 'employee');
create type public.membership_status as enum ('active', 'inactive');
create type public.invitation_status as enum ('pending', 'accepted', 'revoked');
create type public.employment_type as enum ('full_time', 'part_time', 'marginal', 'apprentice', 'other');
create type public.schedule_status as enum ('draft', 'published', 'archived');
create type public.shift_status as enum ('scheduled', 'cancelled');
create type public.pdf_import_status as enum ('uploaded', 'processing', 'needs_review', 'completed', 'failed');
create type public.notification_type as enum (
  'schedule_published',
  'shift_updated',
  'invitation',
  'import_completed',
  'import_failed',
  'general'
);

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------

-- True when `tz` is an IANA timezone name known to Postgres (e.g. 'Europe/Vienna').
create function private.is_valid_timezone(tz text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from pg_catalog.pg_timezone_names where name = tz);
$$;

-- Keeps `updated_at` current on every UPDATE.
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- True when the current request comes from a signed-in end user (not service_role,
-- not a migration/superuser session). Used to apply user-facing rules in triggers only
-- to client requests while letting trusted backend jobs work.
create function private.is_end_user_request()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.role(), '') = 'authenticated';
$$;
