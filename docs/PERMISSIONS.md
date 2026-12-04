# Permissions

All authorization is enforced **in the database**. The app's role checks only decide what UI to
show. Every rule below is covered by a test in
[`supabase/tests/database`](../supabase/tests/database). The schema itself is described in
[DATABASE.md](DATABASE.md).

## Roles

| Database role   | Who                                    | Access                                                                                           |
| --------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `anon`          | Not signed in                          | **Nothing** except `get_invitation` / `preview_invitation` (invite preview). No table privileges |
| `authenticated` | Any signed-in user                     | Grants below, filtered by RLS                                                                    |
| `service_role`  | Backend only (Edge Functions, workers) | Bypasses RLS. **Never shipped in the app**                                                       |

Inside a business, a user's **membership role** decides access:

| Role         | Scope                                                                      |
| ------------ | -------------------------------------------------------------------------- |
| **Owner**    | Whole business                                                             |
| **Manager**  | `location_id` null → every location; set → that location only ("in scope") |
| **Employee** | Own data, plus read access to basic business information                   |

Only **active** memberships grant anything. A deactivated member loses access immediately.

## Access matrix

✅ allowed · 🔸 limited (see note) · — denied

| Table / action                                                       |                                                    Owner                                                    |              Manager (in scope)               |                                   Employee                                   | Other business / outsider |
| -------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------: | :-------------------------------------------: | :--------------------------------------------------------------------------: | :-----------------------: |
| **businesses** read                                                  |                                                     ✅                                                      |                      ✅                       |                                      ✅                                      |             —             |
| businesses update (name, country, timezone, industry, address)       |                                                     ✅                                                      |                       —                       |                                      —                                       |             —             |
| businesses create                                                    |                via `create_business` (any signed-in user becomes owner of the new business)                 |                                               |                                                                              |                           |
| **locations** read                                                   |                                                     ✅                                                      |                      ✅                       |                                      ✅                                      |             —             |
| locations create/update/delete                                       |                                                     ✅                                                      |                       —                       |                                      —                                       |             —             |
| **departments, positions** read                                      |                                                     ✅                                                      |                      ✅                       |                                      ✅                                      |             —             |
| departments, positions write                                         |                                                     ✅                                                      |                       —                       |                                      —                                       |             —             |
| **memberships** read                                                 |                                                   ✅ all                                                    |              ✅ all in business               |                                 🔸 own only                                  |             —             |
| memberships update (role, status, location)                          |                                                    ✅ ¹                                                     |                       —                       |                                      —                                       |             —             |
| memberships insert/delete                                            |          only through `create_business` / `accept_invitation`; never deleted (deactivate instead)           |                                               |                                                                              |                           |
| **employee_details** read                                            |                                                     ✅                                                      |             ✅ employees in scope             |                                 🔸 own only                                  |             —             |
| employee_details write                                               |                                                     ✅                                                      |             ✅ employees in scope             |                                      —                                       |             —             |
| **profiles** read                                                    |                                                 ✅ members                                                  |                  ✅ members                   |                          🔸 self + owners/managers                           |       🔸 self only        |
| profiles name (`update_my_display_name`)                             |                                                   🔸 own                                                    |                    🔸 own                     |               — (chosen at registration / `accept_invitation`)               |   🔸 own (no business)    |
| member name (`set_member_display_name`, audited)                     |                                           ✅ managers & employees                                           |             🔸 employees in scope             |                                      —                                       |             —             |
| profiles language (`preferred_locale`)                               |                                                   🔸 own                                                    |                    🔸 own                     |                                    🔸 own                                    |          🔸 own           |
| profile picture (`set_my_avatar`, `avatars` bucket write)            |                                                   🔸 own                                                    |                    🔸 own                     |                                    🔸 own                                    |          🔸 own           |
| profile picture read                                                 |                                                 ✅ members                                                  |                  ✅ members                   |                   🔸 self + active colleagues (Live Team)                    |       🔸 self only        |
| **Live Team** (`get_team_status`, `team-status:<business>` Realtime) |                                               ✅ all members                                                |        ✅ all members (every location)        |    ✅ all members: name, role, picture, current/next released shift only     |             —             |
| **Team overlap** (`get_my_shift_overlaps`)                           |                                                ✅ own shifts                                                |                 ✅ own shifts                 | ✅ own shifts: colleague name and overlapping time at the same location only |             —             |
| **profile_change_requests** read                                     |                                                  ✅ all ¹                                                   |          🔸 own + employees in scope          |                                 🔸 own only                                  |             —             |
| submit / cancel (`submit_change_request`, `cancel_change_request`)   |                                                   🔸 own                                                    |                    🔸 own                     |                                    🔸 own                                    |             —             |
| review (`review_change_request`)                                     |                                            ✅ (not own request)                                             |    🔸 employees in scope (not own request)    |                                      —                                       |             —             |
| **invitations** read                                                 |                                                     ✅                                                      |       🔸 employee invitations in scope        |                                      —                                       |             —             |
| create (`create_invitation`)                                         |                                           ✅ manager or employee                                            |      🔸 employee, to a location in scope      |                                      —                                       |             —             |
| create QR / link (`create_link_invitation`, employee only)           |                                          ✅ employee, any location                                          |      🔸 employee, to a location in scope      |                                      —                                       |             —             |
| revoke (`revoke_invitation`)                                         |                                                     ✅                                                      |          🔸 those they could create           |                                      —                                       |             —             |
| accept (`accept_invitation`)                                         | email: token **and** matching confirmed email · QR/link: token **and** email verified by code (`amr` = otp) |                                               |                                                                              |                           |
| **schedules** read                                                   |                                                     ✅                                                      | ✅ all statuses in scope; published elsewhere |                          🔸 published/archived only                          |             —             |
| schedules create                                                     |                                                     ✅                                                      |         ✅ in scope (always as draft)         |                                      —                                       |             —             |
| schedules update (`status`)                                          |                                                     ✅                                                      |                  ✅ in scope                  |                                      —                                       |             —             |
| schedules delete                                                     |                                                  🔸 drafts                                                  |              🔸 drafts in scope               |                                      —                                       |             —             |
| **shifts** read                                                      |                                                     ✅                                                      |                  ✅ in scope                  |              🔸 **own shifts in published/archived schedules**               |             —             |
| shifts create/update/delete                                          |                                                    ✅ ²                                                     |                 ✅ in scope ²                 |                                      —                                       |             —             |
| **shift_breaks** read                                                |                                                     ✅                                                      |                  ✅ in scope                  |                       🔸 breaks of own visible shifts                        |             —             |
| shift_breaks write                                                   |                                                    ✅ ²                                                     |                 ✅ in scope ²                 |                                      —                                       |             —             |
| **pdf_imports** read/create/delete                                   |                                                     ✅                                                      |                  ✅ in scope                  |                                      —                                       |             —             |
| pdf_imports update                                                   |                                           🔸 `schedule_id` only ³                                           |            🔸 `schedule_id` only ³            |                                      —                                       |             —             |
| pdf_imports delete                                                   |                                                     ✅                                                      |                  ✅ in scope                  |                                      —                                       |             —             |
| **pdf_import_rows** read                                             |                                                     ✅                                                      |                  ✅ in scope                  |                                      —                                       |             —             |
| pdf_import_rows update                                               |                                  🔸 employee, date, times, break, status ⁴                                  |                 🔸 in scope ⁴                 |                                      —                                       |             —             |
| confirm import (`confirm_pdf_import`)                                |                                                     ✅                                                      |                  ✅ in scope                  |                                      —                                       |             —             |
| remove imported shift, delete only the PDF                           |                                                     ✅                                                      |                  ✅ in scope                  |                                      —                                       |             —             |
| **roster-imports bucket** read/upload/delete                         |                                                     ✅                                                      |            ✅ own location folders            |                                      —                                       |             —             |
| **notifications** read                                               |                                                   🔸 own                                                    |                    🔸 own                     |                                    🔸 own                                    |             —             |
| notifications update                                                 |                                            🔸 own `read_at` only                                            |               🔸 own `read_at`                |                               🔸 own `read_at`                               |             —             |
| **audit_logs** read                                                  |                                                     ✅                                                      |                       —                       |                                      —                                       |             —             |
| audit_logs write                                                     |                                              — (triggers only)                                              |                       —                       |                                      —                                       |             —             |

¹ Owners can't change their own role, and the last active owner can't be demoted or deactivated.
² Not in archived schedules.
³ Processing status and results are written only by the `process-pdf-import` Edge Function (service role).
⁴ Rows are inserted only by the Edge Function; `imported` is set only by `confirm_pdf_import`, and imported rows are frozen.

## Column-level protection

Clients can only write the columns granted to them. Everything else is set by defaults or
triggers, and an attempt to write it fails with `permission denied`:

| Table                                            | Client-writable columns                                                                   |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| profiles                                         | `preferred_locale` (name and picture only through RPCs; a trigger rejects direct changes) |
| businesses                                       | `name`, `country_code`, `timezone`                                                        |
| locations                                        | `business_id` (insert only), `name`, `address`, `timezone`, `is_active`                   |
| memberships                                      | `role`, `status`, `location_id`                                                           |
| employee_details                                 | keys on insert; contract fields                                                           |
| schedules                                        | `business_id`, `location_id`, `week_start` (insert), `status`                             |
| shifts                                           | keys (insert), `membership_id`, `position_id`, times, `notes`, `status`                   |
| shift_breaks                                     | keys (insert), times, `is_paid`                                                           |
| pdf_imports                                      | keys, `storage_path`, file metadata (insert), `schedule_id`                               |
| notifications                                    | `read_at`                                                                                 |
| invitations, audit_logs, profile_change_requests | none (RPC / trigger only)                                                                 |

Clients can never write `published_at`/`published_by`, `created_by`, `uploaded_by`,
extraction results, notification content or audit entries. `invitations.token_hash` can't
even be **read**: select explicit columns from `invitations`, not `*`.

## Preventing privilege escalation

- **No self-service memberships.** There is no INSERT privilege on `memberships`. Joining a
  business requires an owner/manager-issued invitation.
- **Only owners change roles**, and nobody can change their own role.
- **Owners can't be invited.** The `invitations.role` CHECK allows only `manager` and `employee`.
  Ownership is granted by promoting an existing member.
- **Managers can't widen their scope.** They have no update access to memberships, can invite
  only employees, and only to locations they manage.
- **Every business keeps at least one active owner**, enforced by a trigger.
- Membership `business_id` and `user_id` are immutable.

## Invitation security

1. `create_invitation` generates 32 random bytes (256 bits) and stores only
   `hex(sha256(token))`. The raw token is returned **once**, to be delivered to the invitee (by
   an Edge Function sending an email, in a later milestone).
2. `accept_invitation(token)` succeeds only if the invitation is pending and not expired (7 days
   for email invitations, 24 hours for QR / link ones), and:
   - **email invitations:** the caller's **confirmed** auth email equals the invited email;
   - **QR / link invitations** (`kind = 'link'`, no email, role forced to `employee` by CHECK): the
     caller has a confirmed email **and** the session was established with an emailed one-time
     code (JWT `amr` contains `otp`), plus a display name.
     One active business per account is checked first and enforced by the unique index
     `memberships_one_active_per_user`. A unique violation from a concurrent second acceptance is
     reported as "already belongs to another business". The invitation row is locked
     (`FOR UPDATE`), so of two concurrent acceptances of one token exactly one succeeds.
3. `get_invitation(token)` / `preview_invitation(token)` let the link holder (even signed out)
   see the business, role and email. `preview_invitation` also says why a token can't be used
   (`expired`, `revoked`, `used`, `not_found`) and returns business details only while it is
   valid. Neither grants access.
4. Unknown tokens and an email mismatch fail with the generic `invitation is invalid or has
expired`. Expired, revoked and used tokens get their own messages (`invitation has expired`,
   `invitation has been revoked`, `invitation has already been used`). The 256-bit token is the
   credential, so this tells the holder nothing they could use to probe.
5. An invitation is single-use. Pending invitations can be revoked, and only one pending
   invitation per email per business is allowed. Expired ones are revoked automatically when
   the person is re-invited.
6. Token hashes are excluded from audit log entries and are not readable by any client.

## Display names

- Employees choose their name when registering and can confirm or change it in
  `accept_invitation(token, full_name)`. Once their active membership is an employee one,
  `update_my_display_name` refuses (`private.is_name_locked`) and the column has no client
  UPDATE privilege; `profiles_guard_update` rejects any direct change of `full_name`, `email`
  or `avatar_path` by `authenticated` as a second line of defence.
- `set_member_display_name` (rules in `private.can_rename_membership`): owners rename managers
  and employees of their business, managers rename employees in their location scope. Nobody
  renames an owner but that owner. Each rename writes an `audit_logs` row (`table_name =
'profiles'`, old and new name, membership id). User ids and memberships never change.
- `profiles` is the source of truth. The RPCs mirror the name into `auth.users` metadata; the
  app never reads the name from auth metadata (users can write their own metadata).
- Employees ask for corrections of restricted data with `submit_change_request`; reviewers in
  scope approve or reject. Approving a `full_name` request applies the same rename rules.

## Storage

Bucket `avatars` is private (JPEG/PNG/WebP, 2 MB). Object names are `<user_id>/<uuid>.<ext>`:
users may only insert/delete in their own folder, there is no UPDATE policy, and reading
follows `private.can_view_profile` or, since Live Team, any active colleague in the same business
(the profile row itself, including email, stays restricted). The app shows pictures through short-lived signed URLs.
`set_my_avatar` points the profile at an existing object in the caller's folder and returns the
previous path, which the app deletes; `pdf-retention` removes leftovers listed by
`list_orphaned_avatars()` (service role only).

Bucket `roster-imports` is private. The policies parse the object name
`<business_id>/<location_id>/<file>` and require `can_manage_location(business_id, location_id)`.
Malformed names and `..` are rejected. No update policy exists, so files are immutable.

## Account deletion and sessions

`delete_my_account()` is available to every role and deletes the account for real (no
deactivation): the auth user, profile, memberships, employee details, change requests,
notifications and devices; every session and refresh token is revoked. The app removes the
user's picture files first. Shifts in non-archived schedules stay as open shifts; audit
entries keep what changed but lose the actor, names, phone numbers, employee numbers and
request texts. Sole owners must hand over ownership first. The public web page
`/delete-account` offers the same flow for Google Play. Deleting the account is not a
resignation; employees cannot deactivate their own membership.

Sessions: the app offers sign-out on this device (`local`), on all other devices (`others`)
and everywhere (`global`). Revoked devices keep their current access token until it expires
(at most one hour). Per-device session management is intentionally not built yet.

## Service role

The service-role key bypasses RLS and must **only** be used by trusted backend code (Supabase
Edge Functions, CI, migrations). It must never appear in the mobile app, `EXPO_PUBLIC_*`
variables, the repository, or logs. The app uses only the anon/publishable key.

Edge Functions that use it (`process-pdf-import`, `pdf-retention`, `send-push`) first authorize the request:
`process-pdf-import` reads the import with the **caller's** JWT so RLS decides access;
`pdf-retention` requires a shared secret (`PDF_RETENTION_SECRET`), `send-push` requires
`PUSH_DISPATCH_SECRET`. Push tokens (`push_devices`) and delivery records are readable only by the
service role; users manage their own installation through `register_push_device` /
`unregister_push_device` and their own `notification_preferences` row. OCR credentials are Edge
Function secrets as well.

## Checklist for new tables

1. Add `business_id` and composite foreign keys to the parents.
2. `alter table … enable row level security`.
3. Grant only the needed privileges to `authenticated` (column lists for insert/update), and
   nothing to `anon`.
4. Write policies using the `private.*` helpers; never query `memberships` directly inside a
   policy (it would recurse).
5. Add an audit trigger if the data matters.
6. Add tests to the isolation suite (`tests.visible_rows`) and a role-specific suite.
