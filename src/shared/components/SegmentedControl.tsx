import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, shadows, spacing, touchTarget } from '@/shared/theme';

import { AppText } from './AppText';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedControlProps<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  /** `sm`: a low-key switch in a header row; the touch area stays full size. */
  size?: 'md' | 'sm';
  testID?: string;
}

/** Single choice between 2–4 short options (e.g. language, preview role). */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  size = 'md',
  testID,
}: SegmentedControlProps<T>) {
  const small = size === 'sm';
  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={styles.track}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            testID={testID ? `${testID}-${option.value}` : undefined}
            onPress={() => onChange(option.value)}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: selected }}
            hitSlop={small ? { top: spacing.sm, bottom: spacing.sm } : undefined}
            style={[styles.segment, small && styles.small, selected && styles.selected]}
          >
            <AppText
              variant={small ? 'caption' : 'label'}
              tone={selected ? 'primary' : 'secondary'}
              numberOfLines={1}
              align="center"
            >
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.xxs,
    gap: spacing.xxs,
  },
  segment: {
    flex: 1,
    minHeight: touchTarget.min - spacing.xxs * 2,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
  },
  small: {
    minHeight: spacing.xl + spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  selected: {
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    ...shadows.card,
  },
});
