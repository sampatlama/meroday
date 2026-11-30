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
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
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
  maxContentWidth: 640,
  tabBarHeight: 56,
} as const;

export const shadows = {
  card: Platform.select<ViewStyle>({
    ios: {
      shadowColor: colors.shadow,
      shadowOpacity: 0.06,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 2 },
    },
    default: { elevation: 1 },
  }),
  raised: Platform.select<ViewStyle>({
    ios: {
      shadowColor: colors.shadow,
      shadowOpacity: 0.1,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 4 },
    },
    default: { elevation: 4 },
  }),
} as const;
