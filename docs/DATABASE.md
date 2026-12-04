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
  profiles ||--o{ notifications : receives
  profiles ||--o{ push_devices : registers
  profiles ||--o| notification_preferences : configures
  notifications ||--o{ push_deliveries : "sent as"
  push_devices |o--o{ push_deliveries : "delivered to"
  businesses ||--o{ audit_logs : "logged (no FK)"
```

## Enum types

| Type                | Values                                                                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `membership_role`   | `owner`, `manager`, `employee`                                                                                                           |
| `membership_status` | `active`, `inactive`                                                                                                                     |
| `invitation_status` | `pending`, `accepted`, `revoked` (expiry is derived from `expires_at`)                                                                   |
| `invitation_kind`   | `email`, `link` (QR code / shareable link)                                                                                               |
| `employment_type`   | `full_time`, `part_time`, `marginal` (geringfügig), `apprentice`, `other`                                                                |
| `schedule_status`   | `draft`, `published`, `archived`                                                                                                         |
| `shift_status`      | `scheduled`, `cancelled`                                                                                                                 |
| `pdf_import_status` | `uploaded`, `processing`, `needs_review`, `completed`, `failed`                                                                          |
| `notification_type` | `schedule_published`, `shift_updated`, `shift_cancelled`, `shift_reminder`, `invitation`, `import_completed`, `import_failed`, `general` |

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
| `kind`                       | invitation_kind   | `email` (bound to an address) or `link` (QR code / link)    |
| `email`                      | text              | Trimmed, lower-case, validated. **NULL** for `link` (CHECK) |
| `role`                       | membership_role   | `manager` or `employee` only (CHECK)                        |
| `token_hash`                 | text              | `hex(sha256(token))`, unique. **Never readable by clients** |
| `status`                     | invitation_status |                                                             |
| `invited_by`, `accepted_by`  | uuid              | FK → profiles (set null)                                    |
| `expires_at`                 | timestamptz       | Default now + 7 days; `link` invitations now + 24 hours     |
| `accepted_at`, `revoked_at`  | timestamptz       | Required by CHECK for the matching status                   |

A partial unique index allows only **one pending invitation per email per business**.
`invitations_kind_shape` (CHECK) requires an email for `email` invitations and, for `link`
invitations, a NULL email and the `employee` role.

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

| `file_sha256`, `page_count` | text, int | Set by the server; duplicate detection |
| `week_start`, `confidence` | date, numeric | Detected week (Monday) and mean extraction confidence |
| `processed_at`, `confirmed_by` | timestamptz, uuid | Processing time; who confirmed |
| `retain_until`, `file_deleted_at` | timestamptz | Set by trigger from `businesses.pdf_retention_days` |

Processing fields (`status`, `extraction_*`, `error_details`, `file_sha256`, …) are written by
the `process-pdf-import` Edge Function with the service role, never by the app. A partial unique
index allows one active import (processing, needs_review, completed) per file per location.
Completed imports can't be deleted. See [PDF_IMPORT.md](PDF_IMPORT.md).

### pdf_import_rows

One extracted shift per row, reviewed before anything is created.

| Column                                      | Type              | Notes                                                               |
| ------------------------------------------- | ----------------- | ------------------------------------------------------------------- |
| `import_id`, `business_id`, `location_id`   | uuid              | `(import_id, business_id, location_id)` → pdf_imports (cascade)     |
| `row_index`, `page`, `source_text`          | int, int, text    | Unique per import; the raw text the row came from                   |
| `extracted_name`, `matched_membership_id`   | text, uuid        | Same-business membership FK; null = unmatched                       |
| `match_candidates`                          | jsonb             | `[{membershipId, name, score}]`                                     |
| `shift_date`, `start_time`, `end_time`      | date, time        | Local times; end ≤ start = overnight                                |
| `break_minutes`, `break_start`, `break_end` | int, time         | Break info; managers may edit the start, `break_end` follows        |
| `confidence`                                | numeric(4,3)      | 0–1                                                                 |
| `review_status`                             | import_row_status | `pending` → `approved`/`rejected` → `imported` (only by confirming) |
| `validation_errors`                         | jsonb             | `[{code, severity}]`; blocking codes recomputed by trigger          |
| `created_shift_id`, `edited_at/by`          | uuid, …           | Shift created at confirmation; last reviewer (from the session)     |
| `metadata`                                  | jsonb             | Server-only extraction facts (colour, bar, printed hours, …)        |

### roster_name_aliases

Names printed in a location's rosters: a member's nickname (`Sam` → Sampat Lama) or a label to
ignore (a visiting manager). Unique per location, case-insensitive. Managers of the location can
read, add (`source = 'manual'`) and delete. Rows with `source = 'learned'` are written only by
the `pdf_import_rows_learn_alias` trigger, when a row is imported with an employee the manager
chose instead of the automatic match. Exactly one of `membership_id` / `ignored` is set.

### notifications

| Column                           | Type              | Notes                                                                                  |
| -------------------------------- | ----------------- | -------------------------------------------------------------------------------------- |
| `business_id`, `recipient_id`    | uuid              | → businesses, → profiles; recipient must be a member (trigger) except for `invitation` |
| `type`                           | notification_type |                                                                                        |
| `title`, `body`                  | text              | Written in the recipient's `preferred_locale`                                          |
| `data`                           | jsonb             | e.g. `{schedule_id, location_id, week_start}`                                          |
| `read_at`                        | timestamptz       | The only field recipients can change                                                   |
| `push_status`, `push_claimed_at` | text, timestamptz | `pending` → `sending` → `sent` / `skipped` / `failed` (service role only)              |
| `dedupe_key`                     | text              | Unique per recipient when set (e.g. one reminder per shift start)                      |
| `seq`                            | bigint identity   | Strict creation order (collapsing quick successive shift edits)                        |

Publishing a schedule inserts one `schedule_published` notification for each employee with a
scheduled shift in it; changes to published shifts insert `shift_updated` / `shift_cancelled`.
Rows that existed before push delivery were marked `skipped`. Push delivery: see
[NOTIFICATIONS.md](NOTIFICATIONS.md).

### push_devices, notification_preferences, push_deliveries

| Table                      | Purpose                                                                                                        | Client access                                 |
| -------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `push_devices`             | One row per app installation: `installation_id` (unique), `expo_push_token` (unique, format-checked), platform | none (only `register/unregister_push_device`) |
| `notification_preferences` | Optional row per user: global switch, one switch per type, `reminder_minutes_before` (15–1440, fixed options)  | own row: select, insert, update               |
| `push_deliveries`          | One row per notification and device (`unique`), Expo ticket, receipt, error                                    | none                                          |

### audit_logs

`id bigint identity`, `business_id`, `actor_id`, `action` (INSERT/UPDATE/DELETE), `table_name`,
`record_id`, `old_data`, `new_data`. Triggers append a row for every change to businesses,
locations, memberships, employee_details, departments, positions, invitations (without
`token_hash`), schedules, shifts, shift_breaks and pdf_imports. There is deliberately **no
foreign key**, so history survives deletes. The table is append-only for clients.

## Functions

### RPCs (callable by signed-in users)

| Function                                                                                                                                   | Purpose                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `create_business(p_name, p_industry, p_street_address, p_postal_code, p_city, p_country_code = 'AT', p_timezone = 'Europe/Vienna') → uuid` | Creates the business and the caller's owner membership atomically                                                                                            |
| `get_invitation(token) → (business_name, location_name, role, email, expires_at)`                                                          | Invite-link preview; callable signed out; empty for invalid/used/revoked/expired tokens                                                                      |
| `create_invitation(business_id, email, role, location_id) → (invitation_id, token, expires_at)`                                            | Returns the raw token **once**; only its hash is stored                                                                                                      |
| `accept_invitation(token, full_name?) → membership_id`                                                                                     | Email invitations: token **and** confirmed email equal to the invited one. QR / link: token, email verified by code in this session (`amr` = otp) and a name |
| `create_link_invitation(business_id, location_id) → (invitation_id, token, expires_at)`                                                    | QR / link invitation: employee only, 24 h, single use, max 20 open per business; token returned **once**                                                     |
| `preview_invitation(token) → (state, kind, business_name, location_name, role, email, expires_at)`                                         | Public preview with the reason a token can't be used: `valid`, `expired`, `revoked`, `used`, `not_found`                                                     |
| `revoke_invitation(invitation_id)`                                                                                                         | Revokes a pending invitation                                                                                                                                 |
| `save_shift(shift_id, schedule_id, membership_id, position_id, starts_at, ends_at, notes, breaks) → uuid`                                  | Creates/updates a shift and replaces its breaks atomically (null employee = open shift)                                                                      |
| `publish_schedule(schedule_id) → timestamptz`                                                                                              | Validates a draft (active members, working time) and publishes; notifies employees                                                                           |
| `confirm_pdf_import(import_id) → {created, duplicates, schedule_ids}`                                                                      | Turns approved import rows into **draft** shifts in one transaction; see PDF_IMPORT.md                                                                       |
| `delete_my_account()`                                                                                                                      | Deletes the caller's account (re-auth in the app). Refuses for a sole owner. Shifts become open shifts; audit log and invitation emails are anonymised       |
| `update_my_display_name(full_name)`                                                                                                        | Own name; refused while the caller's active membership is `employee`                                                                                         |
| `set_member_display_name(membership_id, full_name)`                                                                                        | Owner → managers/employees, manager → employees in scope; audited                                                                                            |
| `set_my_avatar(path) → previous_path`                                                                                                      | Points the profile at an own object in the `avatars` bucket (null removes)                                                                                   |
| `submit_change_request` / `cancel_change_request` / `review_change_request`                                                                | Correction requests for restricted data (table `profile_change_requests`)                                                                                    |
| `list_orphaned_avatars(limit)`                                                                                                             | Service role only: unreferenced picture files for the retention job                                                                                          |
| `get_team_status(business_id) → jsonb`                                                                                                     | Live Team: any active member; members with name, role, avatar path and current/next released shift (+ breaks); see below                                     |
| `get_my_shift_overlaps(business_id, from, to) → table`                                                                                     | Team overlap: any active member, own released shifts only; same-location colleagues’ names and the overlapping interval (clipped), range ≤ 62 days           |
| `export_my_data() → jsonb`                                                                                                                 | The caller's own data as JSON (RLS applies; no push tokens)                                                                                                  |
| `register_push_device(installation_id, expo_push_token, platform, app_version)` / `unregister_push_device(installation_id)`                | Store/remove this installation's push token for the caller (see NOTIFICATIONS.md)                                                                            |

Service-role only (used by the `send-push` Edge Function): `enqueue_shift_reminders`,
`claim_push_batch`, `complete_push_batch`, `pending_push_receipts`, `record_push_receipts`,
`prune_push_data`.

`save_shift` requires every break to state `is_paid` explicitly (breaks are never assumed unpaid).

### Private helpers

`is_member`, `has_role`, `is_owner`, `can_manage_location`, `can_manage_membership`,
`is_own_membership`, `schedule_is_released`, `can_manage_shift`, `can_view_profile`,
`can_manage_invitation`, `can_manage_roster_object`, `location_timezone`,
`is_valid_timezone`, `is_end_user_request`, `can_receive_team_status`. All are `SECURITY DEFINER` with an empty
`search_path`, and they only answer questions about the **current** user.

### Triggers

| Trigger                                                                   | Effect                                                                            |
| ------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `on_auth_user_created` / `…email_changed`                                 | Create or sync `profiles`                                                         |
| `memberships_guard_update`                                                | Immutable keys, no self role change, keeps the last owner                         |
| `schedules_guard_write`                                                   | Drafts only on insert, valid status transitions, sets publish metadata            |
| `schedules_notify_published`                                              | Creates notifications on publish                                                  |
| `shifts_notify_change`                                                    | `shift_updated` / `shift_cancelled` for changes to published shifts               |
| `invitations_notify`                                                      | `invitation` notification for an existing account with that email                 |
| `notifications_guard_recipient`                                           | Recipient must be a member, except for invitation notices                         |
| `shifts_validate`                                                         | Week range in local time, active member, archived lock                            |
| `shift_breaks_validate`, `shifts_check_breaks`                            | Breaks stay inside shifts; archived lock                                          |
| `pdf_imports_set_uploader`                                                | `uploaded_by` from the session                                                    |
| `pdf_imports_set_retention`                                               | `retain_until` from the business retention setting                                |
| `pdf_import_rows_validate`                                                | Recomputes blocking errors, records reviewer, freezes imported rows               |
| `pdf_import_rows_validate_break`                                          | Break inside the shift (`breakOutsideShift`), keeps `break_end` in sync           |
| `pdf_import_rows_learn_alias`                                             | Learns a manager-corrected name as a roster alias on import                       |
| `shifts_notify_change`                                                    | Notifies employees about changes to published shifts                              |
| `*_team_status*` (shifts, shift_breaks, schedules, memberships, profiles) | Content-free `team_changed` Realtime broadcast for Live Team (released data only) |
| `*_audit`                                                                 | Audit log                                                                         |
| `*_set_updated_at`                                                        | `updated_at`                                                                      |

## Live Team status (migration 20261212090000)

Who is working is **derived, never stored**: `get_team_status(business_id)` (SECURITY DEFINER,
active members only, else `42501`) returns the business timezone, the server time and, per
active member, `membership_id`, `full_name`, `role`, `avatar_path` and up to two released shifts
(`status = 'scheduled'` in a published/archived schedule, `ends_at > now()`) with their breaks and
location name. No emails, notes or employee details. The app computes working / upcoming
(later the same local day) / off duty from these and the clock (`features/team-status/domain`).
The lateral lookup uses `shifts_membership_starts_idx` (bounded by `starts_at > now() - 24 h`), so
no new index was needed.

Changes that can affect status (released shifts and breaks, schedule status, membership
status/role, profile name/picture) send one content-free `team_changed` broadcast per business
and statement via `realtime.send` on the **private** topic `team-status:<business_id>`;
`realtime.send` never raises, so writes are never blocked. A `realtime.messages` SELECT policy
(`private.can_receive_team_status`) lets only active members of that business subscribe; there
is no INSERT policy, so clients cannot send on it. Draft edits send nothing.

## Storage

Private bucket **`roster-imports`**: not public, PDF only, 20 MB limit. Object names are
`<business_id>/<location_id>/<file>.pdf`. Owners and managers responsible for that location can
read, upload and delete. Files are immutable (no update policy). The app should download them
with short-lived signed URLs.

## Migrations

| File                                         | Contents                                                            |
| -------------------------------------------- | ------------------------------------------------------------------- |
| `20261130120000_foundation.sql`              | Extensions, enums, `private` schema, generic helpers                |
| `20261130120100_core_tables.sql`             | Profiles to invitations, constraints, indexes                       |
| `20261130120200_scheduling_tables.sql`       | Schedules to audit_logs, constraints, indexes                       |
| `20261130120300_functions_and_triggers.sql`  | Authorization helpers, triggers, RPCs                               |
| `20261130120400_rls_policies.sql`            | Grants and RLS policies                                             |
| `20261130120500_storage.sql`                 | Private bucket and storage policies                                 |
| `20261201090000_onboarding.sql`              | Business industry/address, `create_business` v2, `get_invitation`   |
| `20261202090000_scheduling.sql`              | Open shifts, `save_shift`, `publish_schedule`, change notifications |
| `20261203090000_pdf_import.sql`              | Import rows, retention, duplicate index, `confirm_pdf_import`       |
| `20261204090000_notification_types.sql`      | `shift_cancelled`, `shift_reminder` notification types              |
| `20261204090100_push_notifications.sql`      | Push devices, preferences, deliveries, reminders, invitation notice |
| `20261205090000_account_deletion_export.sql` | Account deletion and data export                                    |
| `20261206090000_pdf_timeline_import.sql`     | Row metadata, editable break start, `roster_name_aliases`           |
| `20261212090000_live_team_status.sql`        | `get_team_status`, Live Team Realtime signal, colleague avatars     |
| `20261213090000_shift_overlaps.sql`          | `get_my_shift_overlaps`                                             |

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
| `130_push_notifications`      | Token privacy, devices/accounts, preferences, dedupe, receipts, reminders   |

## Multi-tenancy, retention and usage (migration 20261207090000)

All businesses share one Supabase project. Isolation is enforced in Postgres:

- Every business-owned row has `business_id`; child tables use composite foreign keys
  `(business_id, id)` so rows of two businesses can never be linked. RLS is on for every table.
- **One active membership per user**: partial unique index `memberships_one_active_per_user`.
  `create_business` and `accept_invitation` reject with `23505 … already belongs to …`
  (shown as `errors.alreadyInBusiness`). Inactive memberships stay for history.
- Storage object names always start with `<business_id>/`; policies check that prefix.

**Retention** (per business, on `businesses`): `pdf_retention_days` (Edge Function
`pdf-retention`), `notification_retention_days` (default 180, 30–3650) and
`audit_log_retention_days` (default 730, min 365). `private.purge_expired_data()` deletes in
batches and runs daily at 03:17 UTC via pg_cron job `meroday-purge-expired-data`.

**Usage monitoring**

- Owners: `select * from get_business_usage('<business_id>')` (rows + storage bytes).
- Operators (SQL editor / service_role): `select * from private.all_business_usage();` and
  `select * from private.project_usage();` (database bytes, storage bytes vs. plan limits).
- Bandwidth (egress) and Edge Function invocations are not visible in Postgres: check
  Dashboard → Organization → Usage.

**When to upgrade**

- Pro: before the first paying business (Free pauses inactive projects and has no backups),
  or when the DB nears 500 MB, storage 1 GB or egress 5 GB/month.
- Larger compute: sustained CPU/RAM > ~70 %, connection exhaustion, or slow queries in
  `pg_stat_statements`. Partition `audit_logs`/`notifications`/`shifts` only past tens of millions of rows.
