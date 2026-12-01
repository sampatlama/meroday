# Architecture overview

## Product

Meroday is an Austria-first, multi-tenant workforce scheduling app for Android and iOS.

**Roles:** Business Owner, Manager, Employee.

**V1 scope:** business registration, multiple locations, employee invitations and management,
manual shift scheduling, weekly schedule publishing, PDF roster import (text extraction with OCR
fallback), employee personal calendar, planned working-hour calculations, calendar export, push
notifications.

**Excluded from V1:** clock-in/out, payroll, subscription billing, automatic AI shift generation,
leave management, shift swapping.

## Tech stack

| Concern         | Choice                                          | Status                                     |
| --------------- | ----------------------------------------------- | ------------------------------------------ |
| App runtime     | React Native + Expo (SDK 58)                    | Installed                                  |
| Navigation      | Expo Router (file-based, typed routes, JS tabs) | Installed                                  |
| Icons           | @expo/vector-icons (Ionicons)                   | Installed                                  |
| Localization    | Typed in-house dictionaries + expo-localization | Installed                                  |
| Language        | TypeScript (strict)                             | Installed                                  |
| Backend         | Supabase (Postgres 17, Auth, Storage)           | Auth, onboarding and invitations connected |
| Server state    | TanStack Query                                  | Installed                                  |
| Client state    | Zustand (session, locale, active business)      | Installed                                  |
| Validation      | Zod                                             | Installed                                  |
| Notifications   | Expo Notifications + Expo push service          | Installed (send-push Edge Function)        |
| Device calendar | Expo Calendar                                   | Installed (employee export, native only)   |
| Lint / format   | ESLint (eslint-config-expo) + Prettier          | Installed                                  |
| Tests           | Jest (jest-expo) + React Native Testing Library | Installed                                  |

## Database and permissions

See [DATABASE.md](../DATABASE.md) for the schema and [PERMISSIONS.md](../PERMISSIONS.md) for the
authorization model. Both are enforced and tested in the database (`npm run db:validate`).

## Design system and navigation

See [design-system.md](design-system.md) for tokens, components and accessibility rules, and
[navigation.md](navigation.md) for the route tree and the two role experiences.

## Layering

Each feature separates three layers. Dependencies only point downwards.

```
UI (screens in src/app, components in features/*/components)
        │  calls hooks only
        ▼
Business logic (features/*/hooks, features/*/domain)
        │  pure functions + TanStack Query hooks; no direct Supabase calls in UI
        ▼
Data access (features/*/api)
        │  the only place that talks to Supabase; validates responses with Zod
        ▼
Supabase (Postgres + RLS, Storage, Auth)
```

- **Route files** in `src/app` are thin: they compose feature components and read route params.
- **Domain logic** (e.g. planned-hour calculation, roster parsing) is pure TypeScript with no
  React or Supabase imports, so it is fully unit-testable.
- **Data access** returns typed, validated data; UI never sees raw database rows.

## Non-negotiable rules

1. **Authorization is enforced by the backend.** Every table carries a tenant key
   (`business_id`) and Row Level Security policies. Client-side role checks are UX only.
2. **No secrets in the app.** Only the Supabase URL and anon/publishable key are shipped
   (`EXPO_PUBLIC_*`). The service-role key is used only in migrations, CI or Edge Functions.
3. **Private documents.** Uploaded rosters go to a private Storage bucket, accessed via
   signed URLs scoped by RLS.
4. **Time.** Shift times are stored as `timestamptz` (UTC) and interpreted/displayed in
   `Europe/Vienna` (`APP_TIMEZONE`), handling DST transitions explicitly.
5. **Localization.** German (default) and English. No user-facing string literals in
   components once i18n is introduced.
6. **Schema changes only via migrations** in `supabase/migrations`.
