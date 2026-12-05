/**
 * Color tokens.
 *
 * `palette` holds raw values and must only be referenced from this folder.
 * Components use the semantic `colors` map so the theme can change (e.g. dark mode)
 * without touching component code.
 *
 * Direction: cool, near-neutral greys with hairline borders and a single indigo accent,
 * used sparingly for primary actions, selection and focus. The warm sunrise brand mark is
 * the only warm element. Every text/background pairing used in the app is verified for
 * WCAG AA contrast in `__tests__/colors-test.ts`.
 */
export const palette = {
  white: '#FFFFFF',
  neutral25: '#FBFBFC',
  neutral50: '#F7F7F8',
  neutral100: '#F1F1F3',
  neutral150: '#EBEBEE',
  neutral200: '#E4E4E8',
  neutral300: '#D0D0D6',
  neutral400: '#8E8E99',
  neutral500: '#62626D',
  neutral600: '#45454F',
  neutral900: '#16161A',
  indigo50: '#EFEFFD',
  indigo100: '#E2E3FB',
  indigo600: '#5155D3',
  indigo700: '#4347BC',
  red50: '#FDF1F1',
  red700: '#C0262D',
  amber50: '#FDF5E6',
  amber700: '#9A5A00',
  green50: '#ECF7F0',
  green700: '#17794A',
} as const;

export const colors = {
  /** App canvas behind cards and lists. */
  background: palette.neutral50,
  /** Cards, sheets, inputs, tab bar. */
  surface: palette.white,
  /** Subtle fills: skeletons, disabled inputs, pressed rows, segmented tracks. */
  surfaceMuted: palette.neutral100,
  /** Hover fill for rows and quiet controls (web/pointer devices). */
  surfaceHover: palette.neutral25,
  /**
   * Identity panel (profile header). Historically warm; now a near-white neutral so the
   * avatar and role badge carry the colour. Use textPrimary/textSecondary on it.
   */
  surfaceWarm: palette.neutral25,

  border: palette.neutral200,
  /** Dividers inside cards: lighter than `border` so groups read as one surface. */
  borderSubtle: palette.neutral150,
  borderStrong: palette.neutral300,
  /** Resting border of form inputs; meets 3:1 non-text contrast on surface. */
  borderInput: palette.neutral400,

  textPrimary: palette.neutral900,
  textSecondary: palette.neutral600,
  /** Lowest-emphasis text that still meets AA on surface/background. */
  textMuted: palette.neutral500,
  /** Decorative/disabled only. Not for readable content. */
  textDisabled: palette.neutral400,
  textInverse: palette.white,

  accent: palette.indigo600,
  accentPressed: palette.indigo700,
  accentSubtle: palette.indigo50,
  accentSubtleStrong: palette.indigo100,
  onAccent: palette.white,

  danger: palette.red700,
  dangerSubtle: palette.red50,
  warning: palette.amber700,
  warningSubtle: palette.amber50,
  success: palette.green700,
  successSubtle: palette.green50,

  /** Backdrop behind modals. */
  overlay: 'rgba(16, 16, 22, 0.42)',
  /** Shadow color for elevated surfaces. */
  shadow: palette.neutral900,
} as const;

export type ColorToken = keyof typeof colors;
