import { useState, type ComponentRef, type Ref } from 'react';
import {
  Platform,
  StyleSheet,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import {
  colors,
  maxFontSizeMultiplier,
  radius,
  spacing,
  touchTarget,
  typography,
} from '@/shared/theme';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { IconButton } from './IconButton';

export interface TextFieldProps extends Omit<TextInputProps, 'style' | 'editable'> {
  /** Visible label; also used as the accessibility label. */
  label: string;
  helperText?: string;
  /** When set, the field renders in the error state and the message is announced. */
  errorText?: string;
  leftIcon?: IconName;
  disabled?: boolean;
  /** Labels for the show/hide toggle on secure fields. */
  revealLabels?: { show: string; hide: string };
  containerStyle?: ViewStyle;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}

export function TextField({
  label,
  helperText,
  errorText,
  leftIcon,
  disabled = false,
  secureTextEntry,
  revealLabels = { show: 'Show', hide: 'Hide' },
  containerStyle,
  onFocus,
  onBlur,
  ref,
  ...inputProps
}: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const hasError = Boolean(errorText);

  const borderColor = hasError ? colors.danger : focused ? colors.accent : colors.borderInput;

  return (
    <View style={[styles.container, containerStyle]}>
      <AppText variant="label" tone="primary">
        {label}
      </AppText>
      <View
        style={[
          styles.field,
          { borderColor },
          focused && !hasError && styles.fieldFocused,
          disabled && styles.fieldDisabled,
        ]}
      >
        {leftIcon && <Icon name={leftIcon} size={20} color={colors.textMuted} />}
        <TextInput
          ref={ref}
          {...inputProps}
          editable={!disabled}
          secureTextEntry={secureTextEntry && !revealed}
          accessibilityLabel={label}
          accessibilityHint={errorText ?? helperText}
          accessibilityState={{ disabled }}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          cursorColor={colors.accent}
          maxFontSizeMultiplier={maxFontSizeMultiplier.content}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={styles.input}
        />
        {secureTextEntry && (
          <IconButton
            icon={revealed ? 'eye-off-outline' : 'eye-outline'}
            accessibilityLabel={revealed ? revealLabels.hide : revealLabels.show}
            onPress={() => setRevealed((r) => !r)}
          />
        )}
      </View>
      {hasError ? (
        <AppText
          variant="caption"
          tone="danger"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
        >
          {errorText}
        </AppText>
      ) : helperText ? (
        <AppText variant="caption" tone="muted">
          {helperText}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.xs + spacing.xxs,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: touchTarget.comfortable,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    backgroundColor: colors.surface,
  },
  // A soft accent halo instead of a thicker border, so the text does not shift on focus.
  fieldFocused: Platform.select<ViewStyle>({
    web: { boxShadow: `0 0 0 3px ${colors.accentSubtleStrong}` },
    default: { borderWidth: 1.5 },
  }),
  fieldDisabled: {
    backgroundColor: colors.surfaceMuted,
  },
  input: {
    flex: 1,
    ...typography.body,
    // 16px keeps iOS Safari from zooming into the field on focus.
    fontSize: 16,
    color: colors.textPrimary,
    paddingVertical: spacing.sm,
  },
});
