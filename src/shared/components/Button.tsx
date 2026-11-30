import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { colors, radius, spacing, touchTarget, type ColorToken } from '@/shared/theme';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  accessibilityHint?: string;
  style?: ViewStyle;
  testID?: string;
}

interface VariantStyle {
  background: ColorToken | 'transparent';
  pressed: ColorToken;
  text: ColorToken;
  border?: ColorToken;
}

const variants: Record<ButtonVariant, VariantStyle> = {
  primary: { background: 'accent', pressed: 'accentPressed', text: 'onAccent' },
  secondary: {
    background: 'surface',
    pressed: 'surfaceMuted',
    text: 'textPrimary',
    border: 'borderStrong',
  },
  ghost: { background: 'transparent', pressed: 'accentSubtle', text: 'accent' },
  danger: { background: 'surface', pressed: 'dangerSubtle', text: 'danger', border: 'danger' },
};

const sizes: Record<ButtonSize, { minHeight: number; paddingHorizontal: number; icon: number }> = {
  sm: { minHeight: 36, paddingHorizontal: spacing.md, icon: 16 },
  md: { minHeight: touchTarget.comfortable, paddingHorizontal: spacing.lg, icon: 20 },
  lg: { minHeight: 56, paddingHorizontal: spacing.xl, icon: 22 },
};

/**
 * Buttons grow vertically (min height, not fixed height) so long German labels can wrap
 * to a second line instead of being truncated. Small buttons extend their hit area to 44pt.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  accessibilityHint,
  style,
  testID,
}: ButtonProps) {
  const v = variants[variant];
  const s = sizes[size];
  const inactive = disabled || loading;
  const textColor = colors[v.text];
  const hitSlop = Math.max(0, (touchTarget.min - s.minHeight) / 2);

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      hitSlop={hitSlop}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: s.minHeight,
          paddingHorizontal: s.paddingHorizontal,
          backgroundColor:
            pressed && !inactive
              ? colors[v.pressed]
              : v.background === 'transparent'
                ? 'transparent'
                : colors[v.background],
          borderColor: v.border ? colors[v.border] : 'transparent',
        },
        fullWidth && styles.fullWidth,
        disabled && styles.disabled,
        style,
      ]}
    >
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator size="small" color={textColor} />
        ) : icon ? (
          <Icon name={icon} size={s.icon} color={textColor} />
        ) : null}
        <AppText
          variant={size === 'sm' ? 'label' : 'bodyStrong'}
          style={{ color: textColor }}
          numberOfLines={2}
          align="center"
        >
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    alignSelf: 'flex-start',
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    flexShrink: 1,
  },
  disabled: {
    opacity: 0.45,
  },
});
