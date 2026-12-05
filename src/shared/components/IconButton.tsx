import { Pressable, StyleSheet } from 'react-native';

import { colors, radius, touchTarget } from '@/shared/theme';

import { Icon, type IconName } from './Icon';
import type { InteractionState } from './interaction';

export interface IconButtonProps {
  icon: IconName;
  /** Required: icon-only controls have no visible label. */
  accessibilityLabel: string;
  onPress?: () => void;
  variant?: 'ghost' | 'tonal';
  disabled?: boolean;
  /** `sm` draws a 32pt control with a 16pt icon; the touch area stays 44pt. */
  size?: 'md' | 'sm';
  testID?: string;
}

export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  variant = 'ghost',
  disabled = false,
  size = 'md',
  testID,
}: IconButtonProps) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      hitSlop={size === 'sm' ? 6 : undefined}
      style={({ pressed, hovered }: InteractionState) => [
        styles.base,
        size === 'sm' && styles.small,
        variant === 'tonal' && styles.tonal,
        hovered && styles.hovered,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Icon name={icon} size={size === 'sm' ? 16 : 20} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    width: touchTarget.min,
    height: touchTarget.min,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  small: { width: 32, height: 32, borderRadius: radius.sm },
  tonal: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hovered: {
    backgroundColor: colors.surfaceMuted,
  },
  pressed: {
    backgroundColor: colors.border,
  },
  disabled: {
    opacity: 0.4,
  },
});
