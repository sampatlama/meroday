import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { colors, radius, shadows, spacing, type SpacingToken } from '@/shared/theme';

import type { InteractionState } from './interaction';

export interface CardProps {
  children: ReactNode;
  variant?: 'elevated' | 'outlined' | 'tonal';
  padding?: SpacingToken;
  /** Makes the whole card a single button. Provide an accessibilityLabel that summarises it. */
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function Card({
  children,
  variant = 'elevated',
  padding = 'lg',
  onPress,
  accessibilityLabel,
  style,
  testID,
}: CardProps) {
  const baseStyle = [
    styles.base,
    variant === 'elevated' && styles.elevated,
    variant === 'outlined' && styles.outlined,
    variant === 'tonal' && styles.tonal,
    { padding: spacing[padding] },
    style,
  ];

  if (!onPress) {
    return (
      <View testID={testID} style={baseStyle}>
        {children}
      </View>
    );
  }

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed, hovered }: InteractionState) => [
        baseStyle,
        hovered && styles.hovered,
        pressed && styles.pressed,
      ]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  elevated: {
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  outlined: {
    borderWidth: 1,
    borderColor: colors.border,
  },
  // Secondary panels (summaries, hints, empty sections): a quiet grey well, not a colour.
  tonal: {
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  hovered: {
    borderColor: colors.borderStrong,
  },
  pressed: {
    backgroundColor: colors.surfaceHover,
    borderColor: colors.borderStrong,
  },
});
