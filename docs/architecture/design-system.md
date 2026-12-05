# Design system

Linear-inspired: calm, dense and precise. Cool near-neutral greys, white surfaces with
1 px borders, very soft shadows and **one indigo accent** used sparingly (primary actions,
selection, focus). Inter is the only typeface (regular / medium / semibold), with slightly
negative tracking on headings. The warm sunrise brand mark is the only warm element.
Light theme only for now; all colours are semantic tokens, so a dark theme can be added
later without changing components.

Preview every component in the running app: **Profile → Developer tools → Component gallery**
(development builds only, route `/dev/components`).

## Tokens (`src/shared/theme`)

| File            | Contents                                                                                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `colors.ts`     | Raw `palette` (internal) and semantic `colors`: background, surface, text tiers, accent, danger/warning/success (+ subtle fills), border, overlay |
| `typography.ts` | `display`, `title`, `heading`, `subheading`, `body`, `bodyStrong`, `label`, `caption`, `overline`; explicit line heights; font-scale caps         |
| `layout.ts`     | `spacing` (4-pt scale `xxs`…`xxxl`), `radius` (`xs`…`pill`), `touchTarget` (44/48), `layout` (incl. `wideBreakpoint`, `sidebarWidth`), `shadows`  |
| `responsive.ts` | `useIsWideLayout()`: true from 900 px wide (tablet landscape, desktop browsers)                                                                   |
| `webStyles*.ts` | Browser-only CSS injected at startup: font smoothing, 120 ms transitions, `:focus-visible` ring, selection colour, reduced-motion opt-out         |
| `contrast.ts`   | WCAG contrast-ratio helpers used by the token tests                                                                                               |

Rules:

- Components use semantic tokens only, never hex values or the raw palette.
- `textDisabled` is for decorative or disabled content only; it does not meet contrast for body text.

## Accessibility

- **Contrast:** every text/background pair in use is verified in
  `src/shared/theme/__tests__/colors-test.ts` to meet WCAG AA (4.5:1). Input borders and the
  accent meet 3:1 for non-text UI. Add a pair there when you introduce a new combination.
- **Touch targets:** at least 44×44 pt everywhere; primary controls are 48 pt high. Small buttons
  extend their hit area with `hitSlop`.
- **Dynamic Type:** text scales with OS settings up to 2× (content) or 1.3× (tab bar and other
  chrome, which have fixed space).
- **Roles and states:** buttons, tabs, radios, alerts and progress indicators set
  `accessibilityRole`/`accessibilityState`; icon-only buttons require an `accessibilityLabel`;
  decorative icons and avatars are hidden from screen readers.
- **Motion:** the skeleton pulse stops when the user prefers reduced motion.

## German and English text

German strings are often 30–50% longer. Components are built to grow rather than truncate:

- Buttons use a minimum height (not a fixed height) and wrap to two lines.
- Cards, list rows, stat tiles and headers wrap freely.
- Tab labels shrink by up to 20% before truncating (`adjustsFontSizeToFit`). Tab labels are
  chosen to be short (“Dienstplan”, “Schichten”); screen titles can be longer (“Meine Schichten”).
- Times use the 24-hour clock in both languages; dates are formatted with `Intl` in
  `Europe/Vienna` (`de-AT` / `en-GB`).

## Components (`src/shared/components`)

| Component                                  | Purpose                                                                                           |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| `AppText`                                  | Only text primitive; `variant` + semantic `tone`                                                  |
| `Button`                                   | `primary` / `secondary` / `ghost` / `danger`; `sm`/`md`/`lg`; icon, loading, disabled, full width |
| `IconButton`                               | 44 pt icon-only button (label required)                                                           |
| `TextField`                                | Label, helper, error (announced), left icon, secure toggle, disabled                              |
| `SegmentedControl`                         | Single choice between 2–4 short options                                                           |
| `Card`                                     | `elevated` / `outlined` / `tonal`; optionally pressable                                           |
| `ListItem`                                 | Row with leading/trailing slots, chevron, divider, disabled                                       |
| `Avatar`, `Badge`                          | Initials avatar; status pill in five tones                                                        |
| `Screen`, `ScreenHeader`, `Section`        | Screen scaffold (safe area, scroll, max width), title block, titled group                         |
| `StatTile`, `StatGrid`                     | Metric tiles in a responsive two-column grid                                                      |
| `LoadingState`, `Skeleton`, `SkeletonCard` | Loading states                                                                                    |
| `EmptyState`                               | Icon, title, message, optional action; `compact` variant                                          |
| `ErrorState`                               | Translated default copy, optional retry with loading state                                        |
| `BottomTabBar`, `tabIcon`                  | Navigation for both tab layouts: bottom bar on phones, sidebar on wide screens                    |
| `Sheet`                                    | Editor modal: page sheet / full screen on phones, centred dialog on wide screens                  |

Schedule-specific components live in `src/features/scheduling/components`:
`WeekStrip` (7-day selector with shift dots), `WeekNavigator` (previous/next week),
`ShiftCard` (time, person, position, location, hours, break, draft/published) and
`DailyHoursList` (planned hours per day with proportional bars and text values).

## Interaction and responsive behaviour

- **Hover:** pressables read `hovered` (React Native Web only) through `InteractionState`
  (`src/shared/components/interaction.ts`); native platforms ignore it.
- **Focus:** inputs show an accent border plus a soft halo; other controls get the browser
  `:focus-visible` ring from `webStyles.web.ts`.
- **Wide layout (≥ 900 px):** tab layouts pass `tabBarPosition: 'left'`, so `BottomTabBar`
  renders a 240 px sidebar; `Screen` adds more padding (content column max 720 px);
  `StatTile`s sit four in a row; `Sheet` becomes a centred dialog; auth screens show the form
  in a raised panel.
