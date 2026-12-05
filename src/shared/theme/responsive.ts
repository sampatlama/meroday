import { useWindowDimensions } from 'react-native';

import { layout } from './layout';

/**
 * True on tablets in landscape and desktop browsers. Wide layouts move navigation into a
 * sidebar and give screens a little more breathing room; phones keep the bottom tab bar.
 */
export function useIsWideLayout(): boolean {
  const { width } = useWindowDimensions();
  return width >= layout.wideBreakpoint;
}
