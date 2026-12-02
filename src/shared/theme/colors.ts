/**
 * Color tokens.
 *
 * `palette` holds raw values and must only be referenced from this folder.
 * Components use the semantic `colors` map so the theme can change (e.g. dark mode)
 * without touching component code.
 *
 * Accent: a single deep teal. Neutrals: warm stone (the `slate*` names are kept for stability).
 * Every text/background pairing used in the app is verified for WCAG AA contrast
 * in `__tests__/colors-test.ts`.
 */
export const palette = {
  white: '#FFFFFF',
  slate50: '#F6F3EC',
  slate100: '#EDE8DD',
  slate200: '#E2DCCE',
  slate300: '#CBC3B2',
  slate400: '#A19A8B',
  slate500: '#6A645A',
  slate600: '#4A453D',
  slate700: '#34302A',
  slate900: '#1B1915',
  sand100: '#EFE6D3',
  teal50: '#EBF3FC',
  teal100: '#D5E5F7',
  teal700: '#0E6B63',
  teal800: '#115E59',
  red50: '#FEF2F2',
  red700: '#B91C1C',
  amber50: '#FFFBEB',
  amber700: '#B45309',
  green50: '#F0FDF4',
  green700: '#15803D',
} as const;

export const colors = {
  /** App canvas behind cards and lists. */
  background: palette.slate50,
  /** Cards, sheets, inputs, tab bar. */
  surface: palette.white,
  /** Subtle fills: skeletons, disabled inputs, pressed rows. */
  surfaceMuted: palette.slate100,
  /** Warm beige panel for identity areas (profile header). Use textPrimary/textSecondary on it. */
  surfaceWarm: palette.sand100,

  border: palette.slate200,
  borderStrong: palette.slate300,

  textPrimary: palette.slate900,
  textSecondary: palette.slate600,
  /** Lowest-emphasis text that still meets AA on surface/background. */
  textMuted: palette.slate500,
  /** Decorative/disabled only. Not for readable content. */
  textDisabled: palette.slate400,
  textInverse: palette.white,

  accent: palette.teal700,
  accentPressed: palette.teal800,
  accentSubtle: palette.teal50,
  accentSubtleStrong: palette.teal100,
  onAccent: palette.white,

  danger: palette.red700,
  dangerSubtle: palette.red50,
  warning: palette.amber700,
  warningSubtle: palette.amber50,
  success: palette.green700,
  successSubtle: palette.green50,

  /** Backdrop behind modals. */
  overlay: 'rgba(15, 23, 42, 0.45)',
  /** Shadow color for elevated surfaces. */
  shadow: palette.slate900,
} as const;

export type ColorToken = keyof typeof colors;
