import type { TextStyle } from 'react-native';

/**
 * Typography tokens. Uses the platform system font (SF Pro / Roboto), which has the
 * best legibility, Dynamic Type support and umlaut coverage out of the box.
 *
 * Line heights are explicit so German text (longer words, frequent wrapping) keeps
 * an even vertical rhythm.
 */
/**
 * Font families. Inter for the interface, Fraunces (a warm serif) for display headings.
 * Loaded in the root layout; each weight is its own family so Android and iOS agree.
 */
export const fontFamily = {
  ui: 'Inter_400Regular',
  uiMedium: 'Inter_500Medium',
  display: 'Fraunces_500Medium',
} as const;

export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const satisfies Record<string, TextStyle['fontWeight']>;

export const typography = {
  display: { fontSize: 32, lineHeight: 40, fontFamily: fontFamily.display, letterSpacing: -0.4 },
  title: { fontSize: 24, lineHeight: 32, fontFamily: fontFamily.display, letterSpacing: -0.2 },
  heading: { fontSize: 20, lineHeight: 28, fontFamily: fontFamily.display },
  subheading: { fontSize: 17, lineHeight: 24, fontFamily: fontFamily.uiMedium },
  body: { fontSize: 16, lineHeight: 24, fontFamily: fontFamily.ui },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontFamily: fontFamily.uiMedium },
  label: { fontSize: 14, lineHeight: 20, fontFamily: fontFamily.uiMedium },
  caption: { fontSize: 13, lineHeight: 18, fontFamily: fontFamily.ui },
  overline: {
    fontSize: 13,
    lineHeight: 18,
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
