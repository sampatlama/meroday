# Project structure

```
meroday/
├── assets/                   App icons and splash images
├── docs/                     Documentation (this folder)
├── src/
│   ├── app/                  Expo Router routes ONLY (every file is a screen or layout)
│   │   ├── _layout.tsx       Root stack; role guards (Stack.Protected)
│   │   ├── index.tsx         Redirects to the active role's first tab
│   │   ├── manager/          Manager tabs: dashboard, schedule, employees, profile
│   │   ├── employee/         Employee tabs: home, shifts, statistics, profile
│   │   ├── dev/components.tsx  Component gallery (development builds only)
│   │   └── +not-found.tsx    Unknown route fallback
│   ├── __tests__/            Cross-feature tests (navigation)
│   ├── features/             One folder per business feature
│   │   ├── auth/
│   │   ├── dev-tools/        DEV ONLY: preview-role switcher, component gallery
│   │   ├── home/             Manager dashboard and employee home screens
│   │   ├── profile/          Shared profile screen
│   │   ├── businesses/
│   │   ├── locations/
│   │   ├── employees/
│   │   ├── scheduling/
│   │   ├── roster-import/
│   │   ├── calendar/
│   │   ├── notifications/
│   │   └── team-status/      Live Team (status derived from released shifts)
│   └── shared/               Feature-independent building blocks
│       ├── components/       Design-system components (see design-system.md)
│       ├── constants/        Product constants (timezone, locales)
│       ├── i18n/             German/English dictionaries, `useTranslation`
│       ├── theme/            Design tokens (colors, typography, spacing, radius)
│       └── utils/            Pure helpers (Vienna date/time, durations)
├── supabase/                 migrations/ (schema, RLS, storage), tests/ (pgTAP), config.jsonc
├── app.json                  Expo config
├── eslint.config.js          ESLint flat config
└── tsconfig.json             Strict TypeScript, `@/*` → `src/*`
```

## Inside a feature

Create sub-folders only when needed:

```
features/<feature>/
├── api/          Supabase queries/mutations (data access layer)
├── components/   Feature-specific UI
├── domain/       Pure business logic and types
├── mocks/        ⚠️ Clearly marked sample data for previews (temporary; never shipped as truth)
├── screens/      Screen bodies; route files in src/app re-export them
├── hooks/        TanStack Query hooks and other React hooks
├── schemas/      Zod schemas (forms and API responses)
├── store/        Zustand stores (client-only state)
├── __tests__/    Tests (or colocated `__tests__` in each sub-folder)
└── index.ts      Public API of the feature
```

## Import rules

- Use the `@/` alias for anything outside the current folder: `import { Screen } from '@/shared/components'`.
- Import other features only through their `index.ts`, never their internals.
  Exception: `mocks/` files are imported by explicit path so every use of sample data is
  easy to find (`grep -r "/mocks/" src`) and remove.
- `shared/` must not import from `features/`.
- Nothing imports from `src/app` (enforced by ESLint).

## Tests

Test files are named `*-test.ts(x)` and live in a `__tests__` folder next to the code
they cover (the `jest-expo` preset picks them up). Never put tests inside `src/app`:
Expo Router would treat them as routes. Navigation tests live in `src/__tests__` and render
the real route tree with `expo-router/testing-library`.
