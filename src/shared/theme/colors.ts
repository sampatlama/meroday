/**
 * Color tokens.
 *
 * `palette` holds raw values and must only be referenced from this folder.
 * Components use the semantic `colors` map so the theme can change (e.g. dark mode)
 * without touching component code.
 *
 * Accent: a single deep teal. Neutrals: cool slate greys.
 * Every text/background pairing used in the app is verified for WCAG AA contrast
 * in `__tests__/colors-test.ts`.
 */
export const palette = {
  white: '#FFFFFF',
  slate50: '#F8FAFC',
  slate100: '#F1F5F9',
  slate200: '#E2E8F0',
  slate300: '#CBD5E1',
  slate400: '#94A3B8',
  slate500: '#64748B',
  slate600: '#475569',
  slate700: '#334155',
  slate900: '#0F172A',
  teal50: '#F0FDFA',
  teal100: '#CCFBF1',
  teal700: '#0F766E',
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
