-- Core tenant tables: profiles, businesses, locations, memberships, departments, positions,
-- employee_details and invitations.
--
-- Tenant integrity: child tables reference their parents with COMPOSITE foreign keys that
-- include business_id, e.g. (business_id, location_id) -> locations (business_id, id).
-- This makes it impossible at the database level to link rows of two different businesses.

-- ---------------------------------------------------------------------------
-- profiles: one row per auth user (created by trigger on auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text not null default '' check (char_length(full_name) <= 200),
  preferred_locale text not null default 'de' check (preferred_locale in ('de', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.profiles is 'Public profile of an auth user. Email is a copy of auth.users.email for display.';

-- ---------------------------------------------------------------------------
-- businesses: the tenant
-- ---------------------------------------------------------------------------
create table public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 200),
  country_code text not null default 'AT' check (country_code ~ '^[A-Z]{2}$'),
  timezone text not null default 'Europe/Vienna' check (private.is_valid_timezone(timezone)),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.businesses is 'Tenant. All business-owned data references a business.';
comment on column public.businesses.country_code is 'ISO 3166-1 alpha-2, e.g. AT.';
comment on column public.businesses.timezone is 'IANA timezone used to interpret local schedule dates. Default Europe/Vienna.';

-- ---------------------------------------------------------------------------
-- locations
-- ---------------------------------------------------------------------------
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 200),
  address text check (char_length(address) <= 500),
  timezone text check (timezone is null or private.is_valid_timezone(timezone)),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint locations_business_id_id_key unique (business_id, id),
  constraint locations_business_id_name_key unique (business_id, name)
);
comment on column public.locations.timezone is 'Overrides the business timezone when set.';

-- ---------------------------------------------------------------------------
-- memberships: user x business with a role
-- ---------------------------------------------------------------------------
create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  location_id uuid,
  role public.membership_role not null,
  status public.membership_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint memberships_business_id_user_id_key unique (business_id, user_id),
  constraint memberships_business_id_id_key unique (business_id, id),
  constraint memberships_location_fkey foreign key (business_id, location_id)
    references public.locations (business_id, id) on delete set null (location_id),
  constraint memberships_owner_has_no_location check (role <> 'owner' or location_id is null)
);
comment on column public.memberships.location_id is
  'Owner: always null. Manager: null = all locations, otherwise the one location they manage. Employee: home location.';

-- ---------------------------------------------------------------------------
-- departments and positions (business-wide catalogues)
-- ---------------------------------------------------------------------------
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint departments_business_id_id_key unique (business_id, id),
  constraint departments_business_id_name_key unique (business_id, name)
);

create table public.positions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  department_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 100),
  color text check (color ~ '^#[0-9A-Fa-f]{6}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint positions_business_id_id_key unique (business_id, id),
  constraint positions_business_id_name_key unique (business_id, name),
  constraint positions_department_fkey foreign key (business_id, department_id)
    references public.departments (business_id, id) on delete set null (department_id)
);

-- ---------------------------------------------------------------------------
-- employee_details: employee-specific information, 1:1 with a membership
-- ---------------------------------------------------------------------------
create table public.employee_details (
  membership_id uuid primary key,
  business_id uuid not null,
  employee_number text check (char_length(employee_number) between 1 and 50),
  department_id uuid,
  default_position_id uuid,
  contracted_weekly_minutes integer check (contracted_weekly_minutes between 0 and 6000),
  employment_type public.employment_type,
  start_date date,
  end_date date,
  phone text check (char_length(phone) <= 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employee_details_membership_fkey foreign key (business_id, membership_id)
    references public.memberships (business_id, id) on delete cascade,
  constraint employee_details_department_fkey foreign key (business_id, department_id)
    references public.departments (business_id, id) on delete set null (department_id),
  constraint employee_details_position_fkey foreign key (business_id, default_position_id)
    references public.positions (business_id, id) on delete set null (default_position_id),
  constraint employee_details_employee_number_key unique (business_id, employee_number),
  constraint employee_details_dates_check check (end_date is null or start_date is null or end_date >= start_date)
);
comment on column public.employee_details.contracted_weekly_minutes is 'Contracted working time per week in minutes (e.g. 2400 = 40h).';

-- ---------------------------------------------------------------------------
-- invitations: only a SHA-256 hash of the token is stored
-- ---------------------------------------------------------------------------
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  location_id uuid,
  email text not null check (
    email = lower(btrim(email))
    and char_length(email) <= 320
    and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ),
  role public.membership_role not null check (role in ('manager', 'employee')),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  status public.invitation_status not null default 'pending',
  invited_by uuid references public.profiles (id) on delete set null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint invitations_location_fkey foreign key (business_id, location_id)
    references public.locations (business_id, id) on delete cascade,
  constraint invitations_expiry_after_creation check (expires_at > created_at),
  constraint invitations_accepted_has_timestamp check (status <> 'accepted' or accepted_at is not null),
  constraint invitations_revoked_has_timestamp check (status <> 'revoked' or revoked_at is not null)
);
comment on column public.invitations.token_hash is 'hex(sha256(token)). The raw token is returned once on creation and never stored.';

-- One open invitation per email per business.
create unique index invitations_one_pending_per_email
  on public.invitations (business_id, email)
  where status = 'pending';

-- ---------------------------------------------------------------------------
-- Indexes for foreign keys and common lookups
-- ---------------------------------------------------------------------------
create index memberships_user_id_idx on public.memberships (user_id);
create index memberships_business_location_idx on public.memberships (business_id, location_id);
create index positions_department_idx on public.positions (business_id, department_id);
create index employee_details_department_idx on public.employee_details (business_id, department_id);
create index employee_details_position_idx on public.employee_details (business_id, default_position_id);
create index invitations_business_status_idx on public.invitations (business_id, status);
create index invitations_location_idx on public.invitations (business_id, location_id);
create index businesses_created_by_idx on public.businesses (created_by);
create index employee_details_membership_idx on public.employee_details (business_id, membership_id);
create index invitations_invited_by_idx on public.invitations (invited_by);
create index invitations_accepted_by_idx on public.invitations (accepted_by);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger businesses_set_updated_at before update on public.businesses
  for each row execute function private.set_updated_at();
create trigger locations_set_updated_at before update on public.locations
  for each row execute function private.set_updated_at();
create trigger memberships_set_updated_at before update on public.memberships
  for each row execute function private.set_updated_at();
create trigger departments_set_updated_at before update on public.departments
  for each row execute function private.set_updated_at();
create trigger positions_set_updated_at before update on public.positions
  for each row execute function private.set_updated_at();
create trigger employee_details_set_updated_at before update on public.employee_details
  for each row execute function private.set_updated_at();
