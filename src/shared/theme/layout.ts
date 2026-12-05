import { Platform, type ViewStyle } from 'react-native';

import { colors } from './colors';

/** 4-point spacing scale. */
export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export type SpacingToken = keyof typeof spacing;

export const radius = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  pill: 999,
} as const;

/**
 * Minimum interactive sizes. 44pt is Apple's minimum, 48dp is Android's; we use 48
 * for primary controls and never go below 44 for any tappable element.
 */
export const touchTarget = {
  min: 44,
  comfortable: 48,
} as const;

export const layout = {
  screenPaddingHorizontal: spacing.lg,
  /** Content width cap for tablets so lines stay readable. */
  maxContentWidth: 720,
  tabBarHeight: 56,
  /** Width of the navigation sidebar that replaces the tab bar on wide screens. */
  sidebarWidth: 240,
  /** Window width from which the app switches to the desktop/tablet layout. */
  wideBreakpoint: 900,
} as const;

/**
 * Elevation. Surfaces rely on hairline borders first; shadows only add a hint of depth.
 * Web uses `boxShadow` so the result matches the native look instead of RN-web's fallback.
 */
export const shadows = {
  card: Platform.select<ViewStyle>({
    web: { boxShadow: '0 1px 2px rgba(16, 16, 22, 0.04)' },
    ios: {
      shadowColor: colors.shadow,
      shadowOpacity: 0.04,
      shadowRadius: 2,
      shadowOffset: { width: 0, height: 1 },
    },
    default: { elevation: 1 },
  }),
  raised: Platform.select<ViewStyle>({
    web: {
      boxShadow: '0 1px 2px rgba(16, 16, 22, 0.05), 0 8px 24px -6px rgba(16, 16, 22, 0.12)',
    },
    ios: {
      shadowColor: colors.shadow,
      shadowOpacity: 0.1,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 6 },
    },
    default: { elevation: 4 },
  }),
} as const;
