import type { TextStyle } from 'react-native';

/**
 * Typography tokens. Uses the platform system font (SF Pro / Roboto), which has the
 * best legibility, Dynamic Type support and umlaut coverage out of the box.
 *
 * Line heights are explicit so German text (longer words, frequent wrapping) keeps
 * an even vertical rhythm.
 */
export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const satisfies Record<string, TextStyle['fontWeight']>;

export const typography = {
  display: { fontSize: 32, lineHeight: 40, fontWeight: fontWeight.bold, letterSpacing: -0.5 },
  title: { fontSize: 24, lineHeight: 32, fontWeight: fontWeight.bold, letterSpacing: -0.3 },
  heading: { fontSize: 20, lineHeight: 28, fontWeight: fontWeight.semibold },
  subheading: { fontSize: 17, lineHeight: 24, fontWeight: fontWeight.semibold },
  body: { fontSize: 16, lineHeight: 24, fontWeight: fontWeight.regular },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontWeight: fontWeight.semibold },
  label: { fontSize: 14, lineHeight: 20, fontWeight: fontWeight.medium },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: fontWeight.regular },
  overline: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: fontWeight.semibold,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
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
