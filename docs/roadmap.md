# Roadmap

Milestones are implemented one at a time. Each ends with typecheck, lint and tests passing
and a report of completed work and open issues.

| #   | Milestone                                                                 | Status  |
| --- | ------------------------------------------------------------------------- | ------- |
| 1   | Project foundation: Expo + TypeScript, Expo Router, structure, lint, docs | Done    |
| 2   | Design system and role-based navigation (mock data only)                  | Done    |
| 3   | Database schema, RLS, storage and security tests                          | Done    |
| 4   | Authentication, onboarding, invitations, role-based navigation            | Done    |
| 5   | _Next milestone to be defined_                                            | Pending |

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
