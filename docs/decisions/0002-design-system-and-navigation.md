# 0002 — Design system, navigation and localization

- **Status:** Accepted
- **Date:** 2026-11-30

## Context

Milestone 2 needed a consistent visual language, two role-based navigation experiences and
German/English text before authentication or a backend exists.

## Decisions

1. **In-house design system** in `src/shared/theme` and `src/shared/components` instead of a UI
   kit. The component set is small, and owning it keeps contrast, touch-target and text-length
   rules under our control. Contrast is enforced by unit tests.
2. **Single deep-teal accent** (`#0F766E`) on slate neutrals. Teal reads as calm and
   professional and meets AA contrast on white and on its own subtle tints.
3. **System font**, not a custom typeface: best legibility, Dynamic Type support, no font loading.
4. **Ionicons via `@expo/vector-icons`** (requires `expo-font` and `expo-asset`).
5. **Two route trees** (`/manager/*`, `/employee/*`) with **JS tabs and a custom tab bar**, guarded
   by `Stack.Protected`. Separate trees avoid route-name clashes (both have `profile`) and match
   the different tab sets. The same guard mechanism will be driven by auth later.
6. **Localization without i18next**: typed dictionaries (`en.ts` defines the shape, `de.ts` must
   match it at compile time) with a 30-line `translate()`, a Zustand locale store and
   `expo-localization` for the initial language. German is the default. Revisit if we need
   plural rules or ICU formatting beyond `Intl`.
7. **Vienna-time utilities** (`shared/utils/datetime.ts`) built on `Intl` with DST-aware
   conversion, and **planned hours computed from elapsed time** (UTC instants), so night shifts
   across DST changes count the hours actually worked.
8. **Mock data** lives only in `features/*/mocks/`, carries a ⚠️ header, is imported by explicit
   path, and is labelled “Sample data” in the UI. No fake API layer or fake persistence exists.

## Consequences

- New text/background combinations must be added to the contrast test.
- New strings must be added to `en.ts` first; TypeScript then requires the German translation.
- Removing mocks later means replacing `/mocks/` imports with TanStack Query hooks.
- The locale choice is not persisted yet (resets on app restart).
