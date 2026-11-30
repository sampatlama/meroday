# Development

## Requirements

- Node.js 20+ (developed on Node 24) and npm
- Expo Go or a development build on a device/simulator (Xcode for iOS, Android Studio for Android)

## Setup

```bash
npm install
cp .env.example .env.local   # values are added in the Supabase milestone
npm start
```

Add Expo packages with `npx expo install <package>` so versions match the SDK.

## Scripts

| Script                            | What it does                                    |
| --------------------------------- | ----------------------------------------------- |
| `npm start`                       | Start the Expo dev server                       |
| `npm run ios` / `android` / `web` | Start and open a platform                       |
| `npm run typecheck`               | `tsc --noEmit` with strict settings             |
| `npm run lint`                    | ESLint (Expo config + Prettier + project rules) |
| `npm run lint:fix`                | ESLint with autofix                             |
| `npm run format`                  | Prettier write                                  |
| `npm run format:check`            | Prettier check                                  |
| `npm test`                        | Jest test suite                                 |
| `npm run validate`                | Typecheck, lint, format check and tests         |

Run `npm run validate` before finishing any milestone or opening a pull request.

## Previewing the app

- `npm start`, then press `i` / `a` for a simulator or scan the QR code with Expo Go.
  (Simulators need Xcode / Android Studio installed.)
- `npm run web` runs the same app in a browser; use a phone-sized viewport.
- Register an owner to get the manager experience; invite a second account (Team → Invite)
  to see the employee experience. The component gallery is in **Profile → Developer tools**.
- Typed routes (`.expo/types`) are regenerated while the dev server runs. After adding a route,
  start the dev server once before running `npm run typecheck`.

## Local database

Requires Docker Desktop running.

```bash
npm run db:start:full     # local Postgres + Auth + API + Mailpit (needed by the app)
npm run env:local         # write .env.local (URL + publishable key) for the app
npm start                 # restart the dev server after changing .env.local
npm run db:validate       # reset from migrations, lint, run all database tests
npm run test:integration  # app data layer against the real local Supabase Auth
npm run db:types          # regenerate src/shared/lib/database.types.ts after schema changes
```

Local emails (sign-up confirmation, password reset) are caught by Mailpit at
http://127.0.0.1:54324. A physical phone cannot reach `127.0.0.1`; point
`EXPO_PUBLIC_SUPABASE_URL` at your computer's LAN IP instead.

Create new migrations with `npx supabase migration new <name>`. Details: [DATABASE.md](DATABASE.md).

## Strings

Add every user-facing string to `src/shared/i18n/translations/en.ts`, then to `de.ts`
(TypeScript reports missing keys). Use `const { t } = useTranslation()` in components.

## Mock data

Sample data lives only in `src/features/*/mocks/`, is imported by explicit path, and is
labelled “Sample data” / “Beispieldaten” in the UI. Do not add fake API calls or fake persistence.

## Code style

- Prettier: single quotes, trailing commas, 100-character lines.
- `import type` for type-only imports; imports ordered external → `@/` internal → relative.
- No `any`. Prefer narrowing and Zod parsing over type assertions.
- Components are function components with named exports (route files use default exports,
  as Expo Router requires).

## Environment variables

Only `EXPO_PUBLIC_*` variables are bundled into the app and are therefore public.
Never put the Supabase service-role key or any other secret in the app or in `.env` files
read by the app.
