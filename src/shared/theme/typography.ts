import type { TextStyle } from 'react-native';

/**
 * Typography tokens. Inter throughout, in three weights: regular for reading, medium for
 * labels and emphasis, semibold for headings. Headings use slightly negative tracking for
 * a tight, modern feel; small text keeps neutral tracking so it stays legible.
 *
 * Line heights are explicit so German text (longer words, frequent wrapping) keeps
 * an even vertical rhythm. Each weight is its own family so Android and iOS agree;
 * all are loaded in the root layout.
 */
export const fontFamily = {
  ui: 'Inter_400Regular',
  uiMedium: 'Inter_500Medium',
  uiSemibold: 'Inter_600SemiBold',
  /** Headings. Kept as its own key so display type can change in one place. */
  display: 'Inter_600SemiBold',
} as const;

export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const satisfies Record<string, TextStyle['fontWeight']>;

export const typography = {
  display: { fontSize: 30, lineHeight: 36, fontFamily: fontFamily.display, letterSpacing: -0.75 },
  title: { fontSize: 22, lineHeight: 28, fontFamily: fontFamily.display, letterSpacing: -0.45 },
  heading: { fontSize: 18, lineHeight: 24, fontFamily: fontFamily.display, letterSpacing: -0.25 },
  subheading: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fontFamily.uiSemibold,
    letterSpacing: -0.1,
  },
  body: { fontSize: 15, lineHeight: 22, fontFamily: fontFamily.ui, letterSpacing: -0.05 },
  bodyStrong: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fontFamily.uiMedium,
    letterSpacing: -0.05,
  },
  label: { fontSize: 14, lineHeight: 20, fontFamily: fontFamily.uiMedium },
  caption: { fontSize: 13, lineHeight: 18, fontFamily: fontFamily.ui },
  overline: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fontFamily.uiMedium,
    letterSpacing: 0.1,
  },
} as const satisfies Record<string, TextStyle>;

export type TypographyVariant = keyof typeof typography;

/**
 * Upper bound for OS font scaling. Large enough for accessibility settings,
 * small enough that fixed-height chrome (tab bar) stays usable.
 */
export const maxFontSizeMultiplier = {
  content: 2,
  chrome: 1.3,
} as const;
