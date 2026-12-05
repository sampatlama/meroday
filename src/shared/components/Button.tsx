import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { colors, radius, shadows, spacing, touchTarget, type ColorToken } from '@/shared/theme';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import type { InteractionState } from './interaction';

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
  hovered: ColorToken;
  pressed: ColorToken;
  text: ColorToken;
  border?: ColorToken;
  /** Raised variants get a hairline shadow so they sit on the surface like Linear's buttons. */
  raised?: boolean;
}

const variants: Record<ButtonVariant, VariantStyle> = {
  primary: {
    background: 'accent',
    hovered: 'accentPressed',
    pressed: 'accentPressed',
    text: 'onAccent',
    raised: true,
  },
  secondary: {
    background: 'surface',
    hovered: 'surfaceHover',
    pressed: 'surfaceMuted',
    text: 'textPrimary',
    border: 'border',
    raised: true,
  },
  ghost: {
    background: 'transparent',
    hovered: 'accentSubtle',
    pressed: 'accentSubtleStrong',
    text: 'accent',
  },
  danger: {
    background: 'surface',
    hovered: 'dangerSubtle',
    pressed: 'dangerSubtle',
    text: 'danger',
    border: 'border',
    raised: true,
  },
};

const sizes: Record<
  ButtonSize,
  { minHeight: number; paddingHorizontal: number; icon: number; radius: number }
> = {
  sm: { minHeight: 32, paddingHorizontal: spacing.md, icon: 15, radius: radius.sm },
  md: { minHeight: touchTarget.min, paddingHorizontal: spacing.lg, icon: 18, radius: radius.md },
  lg: { minHeight: 52, paddingHorizontal: spacing.xl, icon: 20, radius: radius.md },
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
      style={({ pressed, hovered }: InteractionState) => [
        styles.base,
        v.raised && shadows.card,
        {
          minHeight: s.minHeight,
          paddingHorizontal: s.paddingHorizontal,
          borderRadius: s.radius,
          backgroundColor:
            pressed && !inactive
              ? colors[v.pressed]
              : hovered && !inactive
                ? colors[v.hovered]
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
          variant={size === 'lg' ? 'bodyStrong' : 'label'}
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
    gap: spacing.xs + spacing.xxs,
    flexShrink: 1,
  },
  disabled: {
    opacity: 0.5,
  },
});
