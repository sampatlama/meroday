import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/shared/theme';

import { AppText } from './AppText';
import { Icon } from './Icon';
import type { InteractionState } from './interaction';

export interface Option<T extends string> {
  value: T;
  label: string;
  description?: string;
}

export interface OptionListProps<T extends string> {
  options: readonly Option<T>[];
  value: T | null;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  errorText?: string;
  testID?: string;
}

/** Vertical single-choice list for longer labels (e.g. industries, roles with descriptions). */
export function OptionList<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  errorText,
  testID,
}: OptionListProps<T>) {
  return (
    <View testID={testID} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel}>
      <View style={[styles.list, errorText ? styles.listError : null]}>
        {options.map((option, index) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              testID={testID ? `${testID}-${option.value}` : undefined}
              onPress={() => onChange(option.value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={option.label}
              accessibilityHint={option.description}
              style={({ pressed, hovered }: InteractionState) => [
                styles.row,
                index > 0 && styles.divider,
                hovered && !selected && styles.hovered,
                selected && styles.selected,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.text}>
                <AppText variant="bodyStrong" tone={selected ? 'accent' : 'primary'}>
                  {option.label}
                </AppText>
                {option.description ? (
                  <AppText variant="caption" tone="secondary">
                    {option.description}
                  </AppText>
                ) : null}
              </View>
              <Icon
                name={selected ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={selected ? colors.accent : colors.textMuted}
              />
            </Pressable>
          );
        })}
      </View>
      {errorText ? (
        <AppText variant="caption" tone="danger" accessibilityRole="alert" style={styles.error}>
          {errorText}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  listError: {
    borderColor: colors.danger,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  divider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  hovered: {
    backgroundColor: colors.surfaceHover,
  },
  selected: {
    backgroundColor: colors.accentSubtle,
  },
  pressed: {
    opacity: 0.8,
  },
  text: {
    flex: 1,
    gap: spacing.xxs,
  },
  error: {
    marginTop: spacing.xs,
  },
});
