# Database

Meroday uses Supabase (PostgreSQL 17). The schema is defined only by the migrations in
[`supabase/migrations`](../supabase/migrations) and verified by the pgTAP suites in
[`supabase/tests/database`](../supabase/tests/database). Access rules are in
[PERMISSIONS.md](PERMISSIONS.md).

## Principles

- **Multi-tenant.** `businesses` is the tenant. Every business-owned row carries `business_id`.
- **Tenant integrity in the schema.** Child tables reference parents with **composite foreign
  keys that include `business_id`**, e.g. `(business_id, location_id) → locations(business_id, id)`.
  The database therefore rejects any row that links data from two businesses, even if a policy
  were wrong.
- **Backend-enforced authorization.** Row Level Security on every table, plus column-level
  `GRANT`s that limit which fields clients may write. See [PERMISSIONS.md](PERMISSIONS.md).
- **Time.** Real instants are `timestamptz` (stored in UTC). Local calendar days (the schedule
  week) are `date`. Local time is interpreted in the location's timezone, falling back to the
  business timezone (default `Europe/Vienna`).
- **Helpers are private.** Authorization helpers and trigger functions live in the `private`
  schema, which is not exposed by the API.

## Entity relationships

```mermaid
erDiagram
  auth_users ||--|| profiles : "1:1 (trigger)"
  profiles ||--o{ memberships : has
  businesses ||--o{ memberships : has
  businesses ||--o{ locations : has
  locations |o--o{ memberships : "scope / home"
  memberships ||--o| employee_details : has
  businesses ||--o{ departments : has
  departments |o--o{ positions : groups
  businesses ||--o{ invitations : issues
  locations ||--o{ schedules : "one per week"
  schedules ||--o{ shifts : contains
  memberships ||--o{ shifts : "assigned to"
  positions |o--o{ shifts : "worked as"
  shifts ||--o{ shift_breaks : has
  locations ||--o{ pdf_imports : receives
  schedules |o--o{ pdf_imports : "imported into"
  memberships ||--o{ notifications : receives
  businesses ||--o{ audit_logs : "logged (no FK)"
```

## Enum types

| Type                | Values                                                                                              |
| ------------------- | --------------------------------------------------------------------------------------------------- |
| `membership_role`   | `owner`, `manager`, `employee`                                                                      |
| `membership_status` | `active`, `inactive`                                                                                |
| `invitation_status` | `pending`, `accepted`, `revoked` (expiry is derived from `expires_at`)                              |
| `employment_type`   | `full_time`, `part_time`, `marginal` (geringfügig), `apprentice`, `other`                           |
| `schedule_status`   | `draft`, `published`, `archived`                                                                    |
| `shift_status`      | `scheduled`, `cancelled`                                                                            |
| `pdf_import_status` | `uploaded`, `processing`, `needs_review`, `completed`, `failed`                                     |
| `notification_type` | `schedule_published`, `shift_updated`, `invitation`, `import_completed`, `import_failed`, `general` |

## Tables

All tables have `created_at timestamptz default now()`. Most also have `updated_at`, which a
trigger keeps current. `id` is a `uuid` (`gen_random_uuid()`) unless noted otherwise.

### profiles

One row per auth user, created by a trigger on `auth.users`.

| Column             | Type | Notes                                                        |
| ------------------ | ---- | ------------------------------------------------------------ |
| `id`               | uuid | PK, FK → `auth.users.id` (cascade)                           |
| `email`            | text | Copy of the auth email (lower-case), kept in sync by trigger |
| `full_name`        | text | ≤ 200 chars, from sign-up metadata `full_name`               |
| `preferred_locale` | text | `de` (default) or `en`; also used for notification language  |

### businesses

| Column                                  | Type              | Notes                                                                                |
| --------------------------------------- | ----------------- | ------------------------------------------------------------------------------------ |
| `name`                                  | text              | Company name, 1–200 chars                                                            |
| `country_code`                          | text              | ISO 3166-1 alpha-2, default `AT`                                                     |
| `timezone`                              | text              | IANA name validated against `pg_timezone_names`, default `Europe/Vienna`             |
| `industry`                              | business_industry | hospitality, retail, healthcare, cleaning, logistics, manufacturing, services, other |
| `street_address`, `postal_code`, `city` | text              | Business address (postal code format checked)                                        |
| `created_by`                            | uuid              | FK → profiles (set null)                                                             |

Created only through `create_business()`, which also creates the owner membership.

### locations

| Column        | Type    | Notes                                      |
| ------------- | ------- | ------------------------------------------ |
| `business_id` | uuid    | FK → businesses (cascade)                  |
| `name`        | text    | Unique per business                        |
| `address`     | text    | ≤ 500 chars                                |
| `timezone`    | text    | Optional override of the business timezone |
| `is_active`   | boolean | Default true                               |

### memberships

A user's role in a business.

| Column        | Type              | Notes                                                                                                                                         |
| ------------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `business_id` | uuid              | FK → businesses (cascade)                                                                                                                     |
| `user_id`     | uuid              | FK → profiles (cascade). **Unique with `business_id`**, so no duplicates                                                                      |
| `location_id` | uuid              | `(business_id, location_id)` → locations. Owner: always null. Manager: null = all locations, else that location only. Employee: home location |
| `role`        | membership_role   |                                                                                                                                               |
| `status`      | membership_status | Members are deactivated, never deleted by clients                                                                                             |

Constraints and triggers:

- Owners can't have a location (CHECK, and the trigger clears it on promotion).
- `business_id` and `user_id` can't change.
- Users can't change their own role.
- The last active owner can't be demoted or deactivated.

### employee_details

Employee-specific information, 1:1 with a membership.

| Column                      | Type            | Notes                                                      |
| --------------------------- | --------------- | ---------------------------------------------------------- |
| `membership_id`             | uuid            | PK; `(business_id, membership_id)` → memberships (cascade) |
| `business_id`               | uuid            |                                                            |
| `employee_number`           | text            | Unique per business                                        |
| `department_id`             | uuid            | Same-business FK (set null)                                |
| `default_position_id`       | uuid            | Same-business FK (set null)                                |
| `contracted_weekly_minutes` | integer         | 0–6000 (2400 = 40 h)                                       |
| `employment_type`           | employment_type |                                                            |
| `start_date`, `end_date`    | date            | `end_date >= start_date`                                   |
| `phone`                     | text            | ≤ 50 chars                                                 |

### departments, positions

Business-wide catalogues. Names are unique per business. A position can belong to a
department (same-business FK) and has an optional `#RRGGBB` colour.

### invitations

| Column                       | Type              | Notes                                                       |
| ---------------------------- | ----------------- | ----------------------------------------------------------- |
| `business_id`, `location_id` | uuid              | Same-business location FK                                   |
| `email`                      | text              | Stored trimmed and lower-case; validated format             |
| `role`                       | membership_role   | `manager` or `employee` only (CHECK)                        |
| `token_hash`                 | text              | `hex(sha256(token))`, unique. **Never readable by clients** |
| `status`                     | invitation_status |                                                             |
| `invited_by`, `accepted_by`  | uuid              | FK → profiles (set null)                                    |
| `expires_at`                 | timestamptz       | Default now + 7 days                                        |
| `accepted_at`, `revoked_at`  | timestamptz       | Required by CHECK for the matching status                   |

A partial unique index allows only **one pending invitation per email per business**.

### schedules

| Column                         | Type              | Notes                                                   |
| ------------------------------ | ----------------- | ------------------------------------------------------- |
| `business_id`, `location_id`   | uuid              | Same-business location FK (cascade)                     |
| `week_start`                   | date              | **Local** Monday (CHECK `isodow = 1`)                   |
| `status`                       | schedule_status   | draft → published → archived (or draft → archived)      |
| `published_at`, `published_by` | timestamptz, uuid | Set by trigger when published; clients can't write them |
| `created_by`                   | uuid              | Set by trigger                                          |

`unique (location_id, week_start)`: one schedule per location per week. Business, location and
week can't change after creation. Only drafts can be deleted.

### shifts

| Column                                      | Type         | Notes                                                                                                                            |
| ------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `schedule_id`, `business_id`, `location_id` | uuid         | `(schedule_id, business_id, location_id)` → schedules (cascade), so the denormalised business/location always match the schedule |
| `membership_id`                             | uuid         | Employee; `(business_id, membership_id)` → memberships, so same business                                                         |
| `position_id`                               | uuid         | Same-business FK (set null)                                                                                                      |
| `starts_at`, `ends_at`                      | timestamptz  | UTC instants                                                                                                                     |
| `notes`                                     | text         | ≤ 1000 chars                                                                                                                     |
| `status`                                    | shift_status | `scheduled` or `cancelled`                                                                                                       |

Rules:

- `ends_at > starts_at`, and the shift lasts at most 24 hours.
- **Overnight shifts** are allowed: the shift may end on the next calendar day.
- The shift must **start** within its schedule week **in local time**. A shift at Monday 00:30 in
  Vienna belongs to the new week even though it is still Sunday in UTC.
- **No overlapping shifts per employee** (exclusion constraint on
  `tstzrange(starts_at, ends_at)`). Cancelled shifts are ignored, and back-to-back shifts are allowed.
- Only active members can be assigned.
- Shifts can't move to another schedule.
- Shifts in archived schedules can't be edited or deleted.

**Planned hours** are elapsed time minus unpaid breaks. Because the timestamps are absolute,
a night shift across a DST change counts the hours actually worked (for example 7 h on the night
of 29 March).

### shift_breaks

| Column                 | Type        | Notes                                        |
| ---------------------- | ----------- | -------------------------------------------- |
| `shift_id`             | uuid        | `(shift_id, business_id)` → shifts (cascade) |
| `starts_at`, `ends_at` | timestamptz | Must lie inside the shift                    |
| `is_paid`              | boolean     | Default false (unpaid)                       |

Breaks within one shift can't overlap. A shift can't be shortened in a way that leaves a break outside it.

### pdf_imports

| Column                                 | Type              | Notes                                                    |
| -------------------------------------- | ----------------- | -------------------------------------------------------- |
| `business_id`, `location_id`           | uuid              | Same-business location FK                                |
| `schedule_id`                          | uuid              | Optional target schedule (same business and location)    |
| `storage_path`                         | text              | Unique; must be `<business_id>/<location_id>/…`, no `..` |
| `original_filename`, `file_size_bytes` | text, int         | Size from 1 byte to 20 MB                                |
| `status`                               | pdf_import_status |                                                          |
| `extraction_method`                    | text              | `text` or `ocr`                                          |
| `extraction_result`, `error_details`   | jsonb             | `failed` requires `error_details`                        |
| `uploaded_by`                          | uuid              | Set from the session by trigger                          |
| `created_at`                           | timestamptz       | Upload timestamp                                         |
| `imported_at`                          | timestamptz       | Required when `completed`                                |

Processing fields (`status`, `extraction_*`, `error_details`, `imported_at`) are written by the
backend import worker with the service role, never by the app.

### notifications

| Column                        | Type              | Notes                                                             |
| ----------------------------- | ----------------- | ----------------------------------------------------------------- |
| `business_id`, `recipient_id` | uuid              | `(business_id, recipient_id)` → memberships(business_id, user_id) |
| `type`                        | notification_type |                                                                   |
| `title`, `body`               | text              | Written in the recipient's `preferred_locale`                     |
| `data`                        | jsonb             | e.g. `{schedule_id, location_id, week_start}`                     |
| `read_at`                     | timestamptz       | The only field recipients can change                              |

Publishing a schedule inserts one `schedule_published` notification for each employee with a
scheduled shift in it. Push delivery (Expo Notifications) will read from this table later.

### audit_logs

`id bigint identity`, `business_id`, `actor_id`, `action` (INSERT/UPDATE/DELETE), `table_name`,
`record_id`, `old_data`, `new_data`. Triggers append a row for every change to businesses,
locations, memberships, employee_details, departments, positions, invitations (without
`token_hash`), schedules, shifts, shift_breaks and pdf_imports. There is deliberately **no
foreign key**, so history survives deletes. The table is append-only for clients.

## Functions

### RPCs (callable by signed-in users)

| Function                                                                                                                                   | Purpose                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `create_business(p_name, p_industry, p_street_address, p_postal_code, p_city, p_country_code = 'AT', p_timezone = 'Europe/Vienna') → uuid` | Creates the business and the caller's owner membership atomically                       |
| `get_invitation(token) → (business_name, location_name, role, email, expires_at)`                                                          | Invite-link preview; callable signed out; empty for invalid/used/revoked/expired tokens |
| `create_invitation(business_id, email, role, location_id) → (invitation_id, token, expires_at)`                                            | Returns the raw token **once**; only its hash is stored                                 |
| `accept_invitation(token) → membership_id`                                                                                                 | Requires the token **and** a confirmed account email equal to the invited email         |
| `revoke_invitation(invitation_id)`                                                                                                         | Revokes a pending invitation                                                            |

### Private helpers

`is_member`, `has_role`, `is_owner`, `can_manage_location`, `can_manage_membership`,
`is_own_membership`, `schedule_is_released`, `can_manage_shift`, `can_view_profile`,
`can_manage_invitation`, `can_manage_roster_object`, `location_timezone`,
`is_valid_timezone`, `is_end_user_request`. All are `SECURITY DEFINER` with an empty
`search_path`, and they only answer questions about the **current** user.

### Triggers

| Trigger                                        | Effect                                                                 |
| ---------------------------------------------- | ---------------------------------------------------------------------- |
| `on_auth_user_created` / `…email_changed`      | Create or sync `profiles`                                              |
| `memberships_guard_update`                     | Immutable keys, no self role change, keeps the last owner              |
| `schedules_guard_write`                        | Drafts only on insert, valid status transitions, sets publish metadata |
| `schedules_notify_published`                   | Creates notifications on publish                                       |
| `shifts_validate`                              | Week range in local time, active member, archived lock                 |
| `shift_breaks_validate`, `shifts_check_breaks` | Breaks stay inside shifts; archived lock                               |
| `pdf_imports_set_uploader`                     | `uploaded_by` from the session                                         |
| `*_audit`                                      | Audit log                                                              |
| `*_set_updated_at`                             | `updated_at`                                                           |

## Storage

Private bucket **`roster-imports`**: not public, PDF only, 20 MB limit. Object names are
`<business_id>/<location_id>/<file>.pdf`. Owners and managers responsible for that location can
read, upload and delete. Files are immutable (no update policy). The app should download them
with short-lived signed URLs.

## Migrations

| File                                        | Contents                                                          |
| ------------------------------------------- | ----------------------------------------------------------------- |
| `20261130120000_foundation.sql`             | Extensions, enums, `private` schema, generic helpers              |
| `20261130120100_core_tables.sql`            | Profiles to invitations, constraints, indexes                     |
| `20261130120200_scheduling_tables.sql`      | Schedules to audit_logs, constraints, indexes                     |
| `20261130120300_functions_and_triggers.sql` | Authorization helpers, triggers, RPCs                             |
| `20261130120400_rls_policies.sql`           | Grants and RLS policies                                           |
| `20261130120500_storage.sql`                | Private bucket and storage policies                               |
| `20261201090000_onboarding.sql`             | Business industry/address, `create_business` v2, `get_invitation` |

Never edit a migration that has been applied to a shared or hosted database; add a new one.
(The files above have not been deployed anywhere yet.)

## Local development and tests

Requires Docker.

```bash
npm run db:start      # start local Postgres (first run pulls the image)
npm run db:reset      # recreate the database from migrations
npm run db:test       # run the pgTAP security and data-rule suites
npm run db:lint       # schema lint + Supabase security/performance advisors
npm run db:validate   # reset + lint + test
```

The test suites share a fixture ([`supabase/tests/helpers/fixtures.psql`](../supabase/tests/helpers/fixtures.psql))
with **two businesses and nine users** (owners, a location manager, a business-wide manager,
employees at different locations, and an outsider). Every test runs in a rolled-back transaction.

| Suite                         | Covers                                                                      |
| ----------------------------- | --------------------------------------------------------------------------- |
| `010_structure`               | RLS enabled everywhere, no anon access, private bucket, hidden token hashes |
| `020_tenant_isolation`        | No cross-business reads or writes, for every role and table                 |
| `030_employee_access`         | Own published shifts only; read-only access; profile/notification limits    |
| `040_manager_access`          | Location scope for schedules, shifts, breaks, details, invitations, imports |
| `050_owner_and_roles`         | Business creation, owner powers, escalation and last-owner protection       |
| `060_invitations`             | Hashing, email binding, single use, expiry, revocation, reactivation        |
| `070_data_rules`              | Time validity, overnight, DST, week bounds, overlaps, archived lock, FKs    |
| `080_storage_and_imports`     | Storage folder scoping, uploads, import record integrity                    |
| `090_notifications_and_audit` | Publish notifications (de/en), audit log contents and protection            |
| `100_onboarding`              | Business profile via RPC, invitation preview, no self-invites               |
