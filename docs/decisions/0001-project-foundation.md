# 0001 — Project foundation

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

Meroday needs a cross-platform mobile codebase that can grow feature by feature with
strict typing and a clear separation between UI, business logic and data access.

## Decision

- Expo (managed workflow, Continuous Native Generation) with Expo Router for navigation.
  Native `ios/` and `android/` folders are generated, not committed.
- Routes live in `src/app`; all other code lives in `src/features/<feature>` or `src/shared`.
- Strict TypeScript with `noUncheckedIndexedAccess`, plus the `@/*` alias for `src/*`.
- ESLint flat config extending `eslint-config-expo`, with Prettier run through ESLint.
- Jest via `jest-expo` and React Native Testing Library.
- Development tooling is kept in `devDependencies`.

## Consequences

- Native configuration changes go through `app.json` and config plugins.
- Libraries with native code outside Expo Go require a development build.
- Feature boundaries are by convention plus a small set of lint rules; stricter boundary
  enforcement can be added later if needed.
