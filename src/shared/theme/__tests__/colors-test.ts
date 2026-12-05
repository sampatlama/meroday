import { colors } from '../colors';
import { CONTRAST_AA, contrastRatio } from '../contrast';

describe('contrastRatio', () => {
  it('matches known WCAG reference values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
    // Order of arguments must not matter.
    expect(contrastRatio('#FFFFFF', '#777777')).toBeCloseTo(contrastRatio('#777777', '#FFFFFF'));
  });

  it('rejects non-hex input', () => {
    expect(() => contrastRatio('red', '#FFFFFF')).toThrow();
  });
});

describe('color tokens', () => {
  // [foreground, background] pairs that render readable text in the app.
  const textPairs: [keyof typeof colors, keyof typeof colors][] = [
    ['textPrimary', 'background'],
    ['textPrimary', 'surface'],
    ['textPrimary', 'surfaceMuted'],
    ['textSecondary', 'background'],
    ['textSecondary', 'surface'],
    ['textSecondary', 'surfaceMuted'],
    ['textMuted', 'background'],
    ['textMuted', 'surface'],
    ['accent', 'surface'],
    ['accent', 'background'],
    ['accent', 'accentSubtle'],
    ['accent', 'accentSubtleStrong'],
    ['onAccent', 'accent'],
    ['onAccent', 'accentPressed'],
    ['textInverse', 'danger'],
    ['danger', 'surface'],
    ['danger', 'dangerSubtle'],
    ['warning', 'warningSubtle'],
    ['success', 'successSubtle'],
    ['textPrimary', 'surfaceWarm'],
    ['textSecondary', 'surfaceWarm'],
    ['textMuted', 'surfaceMuted'],
    ['textSecondary', 'surfaceHover'],
    ['accent', 'surfaceMuted'],
  ];

  it.each(textPairs)('%s on %s meets WCAG AA for normal text', (fg, bg) => {
    expect(contrastRatio(colors[fg], colors[bg])).toBeGreaterThanOrEqual(CONTRAST_AA.normalText);
  });

  it('input borders are distinguishable from the surface (non-text contrast)', () => {
    // Inputs use the input border at rest and accent when focused.
    expect(contrastRatio(colors.borderInput, colors.surface)).toBeGreaterThanOrEqual(
      CONTRAST_AA.uiComponent,
    );
    expect(contrastRatio(colors.accent, colors.surface)).toBeGreaterThanOrEqual(
      CONTRAST_AA.uiComponent,
    );
  });
});
