import { colors } from './colors';

const STYLE_ID = 'meroday-web-styles';

/**
 * Browser-only polish that React Native styles cannot express: font smoothing, short
 * colour transitions on interactive elements, a visible keyboard focus ring and the text
 * selection colour. Respects `prefers-reduced-motion`.
 */
const css = `
html, body { background-color: ${colors.background}; }
body { -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility; }
::selection { background-color: ${colors.accentSubtleStrong}; }
[role="button"], [role="tab"], [role="radio"], [role="checkbox"], [role="switch"], [role="link"], a {
  transition: background-color 120ms ease, border-color 120ms ease, opacity 120ms ease, box-shadow 160ms ease, transform 120ms ease;
}
[role="button"]:active, [role="tab"]:active { transform: translateY(0.5px); }
:focus { outline: none; }
:focus-visible { outline: 2px solid ${colors.accent}; outline-offset: 2px; border-radius: 6px; }
input:focus-visible, textarea:focus-visible { outline: none; }
@media (prefers-reduced-motion: reduce) {
  * { transition: none !important; animation: none !important; }
}
`;

export function injectWebStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = css;
  document.head.appendChild(style);
}
