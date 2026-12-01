# Roadmap

Milestones are implemented one at a time. Each ends with typecheck, lint and tests passing
and a report of completed work and open issues.

| #   | Milestone                                                                 | Status  |
| --- | ------------------------------------------------------------------------- | ------- |
| 1   | Project foundation: Expo + TypeScript, Expo Router, structure, lint, docs | Done    |
| 2   | Design system and role-based navigation (mock data only)                  | Done    |
| 3   | Database schema, RLS, storage and security tests                          | Done    |
| 4   | Authentication, onboarding, invitations, role-based navigation            | Done    |
| 5   | Manager scheduling                                                        | Done    |
| 6   | PDF schedule import                                                       | Done    |
| 7   | Employee experience and calendar export                                   | Done    |
| 8   | Push notifications and planned working-hour statistics                    | Done    |
| 9   | _Next milestone to be defined_                                            | Pending |

## Milestone 1 notes

- Expo SDK 58, React Native 0.88, React 19.3, TypeScript 6.0.
- Routes in `src/app`, path alias `@/*` → `src/*`, typed routes enabled.
- No authentication, database or Supabase code yet.

## Milestone 2 notes

- Design tokens, 20+ shared components, schedule components, German/English i18n.
- Manager and employee tab navigation, guarded by a dev-only preview role.
- Vienna date/time utilities and planned-hours calculation with DST tests.
- Screens show clearly marked sample data; there is no backend or fake API.
- See [design-system.md](architecture/design-system.md), [navigation.md](architecture/navigation.md)
  and [ADR 0002](decisions/0002-design-system-and-navigation.md).

## Milestone 3 notes

- 14 tables, 6 migrations, RLS on everything, column-level grants, private PDF bucket.
- 208 pgTAP tests against the real Supabase Postgres image (two businesses, nine users).
- The app is **not** connected to Supabase yet (no client, no credentials); UI still uses mock data.
- See [DATABASE.md](DATABASE.md), [PERMISSIONS.md](PERMISSIONS.md), [ADR 0003](decisions/0003-database-and-authorization.md).

## Milestone 4 notes

- Supabase Auth with secure session storage, PKCE links, password reset, sign-out with token revocation.
- Owner onboarding (business, industry, address, Austria/Vienna, first location), resumable.
- Invitations: server-validated, hashed, single-use, expiring links shared via the share sheet.
- Navigation derived from server memberships; multiple businesses with switching.
- The dev preview-role switcher was removed (replaced by real roles).
- Schedule, shift and statistics screens still show sample data.
- See [AUTHENTICATION.md](AUTHENTICATION.md) and [ADR 0004](decisions/0004-authentication.md).

## Milestone 5 notes

- Weekly schedule editor with departments, positions, open (unassigned) shifts, multiple breaks
  and overnight shifts; `save_shift` saves a shift and its breaks atomically.
- `publish_schedule` validates on the server and notifies employees; later changes to published
  shifts notify the affected employees. Shifts in published schedules are cancelled, not deleted.
- Clock-in/out is intentionally not implemented.

## Milestone 6 notes

- PDF roster import: upload, server-side extraction (unpdf/pdf.js, OCR fallback via Google
  Vision EU), name matching, review of every row, atomic confirmation into **draft** shifts.
- Duplicate files (SHA-256) and duplicate shifts are detected; unmatched names block
  confirmation until decided; original PDFs are kept until the retention date.
- See [PDF_IMPORT.md](PDF_IMPORT.md) and [ADR 0005](decisions/0005-pdf-import.md).

## Milestone 7 notes

- Employee home: today's shift(s) incl. running night shifts, next shift, upcoming shifts,
  planned hours this week/month, recent schedule changes (from the notification inbox).
- My shifts: week strip and month calendar; shift detail with workplace, position, times,
  breaks, planned working time, notes, overnight and DST hints.
- Statistics: planned hours this week/month, shift count, average per shift, previous weeks and
  months, all labelled as **planned** hours. No payroll calculation.
- Calendar export with Expo Calendar (native builds only). See [CALENDAR.md](CALENDAR.md) and
  [ADR 0006](decisions/0006-calendar-export.md).
- Europe/Vienna tests cover overnight shifts, both 2026 DST transitions, month/week attribution
  and device-timezone independence (suites pass under `TZ=America/New_York`, `Asia/Kathmandu`,
  `Pacific/Auckland`).

## Milestone 8 notes

- Push notifications (Expo) for published schedules, changed and cancelled shifts, upcoming-shift
  reminders and invitations, delivered by the `send-push` Edge Function from the inbox table.
- Generic payloads without employee data; tokens readable only by the service role; one row per
  installation; multiple devices; invalid tokens removed via tickets/receipts; per-device dedupe;
  server-side preferences (global, per type, reminder lead time).
- Planned working-time module: elapsed vs. paid time, paid/unpaid breaks (never assumed unpaid),
  overnight and DST handling, daily/weekly/monthly totals. New statistics dashboard.
- `save_shift` now rejects breaks without `is_paid`.
- Not done: the scheduled invocation of `send-push` (needs project URL + secret, see
  NOTIFICATIONS.md), EAS project id and push credentials.
- See [NOTIFICATIONS.md](NOTIFICATIONS.md) and [ADR 0007](decisions/0007-push-notifications.md).
