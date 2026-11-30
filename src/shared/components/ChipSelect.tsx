import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { colors, radius, spacing, touchTarget } from '@/shared/theme';

import { AppText } from './AppText';

export interface Chip<T extends string> {
  value: T;
  label: string;
  /** Second line, e.g. a date under a weekday. */
  sublabel?: string;
  /** Small colour dot (e.g. a position colour). */
  color?: string | null;
}

export interface ChipSelectProps<T extends string> {
  options: readonly Chip<T>[];
  value: T | null;
  onChange: (value: T) => void;
  accessibilityLabel: string;
  /** Wrap onto several lines (default) or scroll horizontally in one line. */
  layout?: 'wrap' | 'scroll';
  disabled?: boolean;
  testID?: string;
}

/** Compact single-choice chips. Labels never truncate; chips wrap or scroll instead. */
export function ChipSelect<T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  layout = 'wrap',
  disabled = false,
  testID,
}: ChipSelectProps<T>) {
  const chips = options.map((option) => {
    const selected = option.value === value;
    return (
      <Pressable
        key={option.value}
        testID={testID ? `${testID}-${option.value}` : undefined}
        onPress={() => onChange(option.value)}
        disabled={disabled}
        accessibilityRole="radio"
        accessibilityLabel={option.sublabel ? `${option.label} ${option.sublabel}` : option.label}
        accessibilityState={{ checked: selected, disabled }}
        style={({ pressed }) => [
          styles.chip,
          selected && styles.selected,
          pressed && !selected && styles.pressed,
          disabled && styles.disabled,
        ]}
      >
        {option.color ? <View style={[styles.dot, { backgroundColor: option.color }]} /> : null}
        <View style={styles.text}>
          <AppText variant="label" tone={selected ? 'inverse' : 'primary'} align="center">
            {option.label}
          </AppText>
          {option.sublabel ? (
            <AppText variant="caption" tone={selected ? 'inverse' : 'muted'} align="center">
              {option.sublabel}
            </AppText>
          ) : null}
        </View>
      </Pressable>
    );
  });

  if (layout === 'scroll') {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="radiogroup"
        accessibilityLabel={accessibilityLabel}
        contentContainerStyle={styles.row}
        testID={testID}
      >
        {chips}
      </ScrollView>
    );
  }
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={[styles.row, styles.wrap]}
      testID={testID}
    >
      {chips}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  wrap: {
    flexWrap: 'wrap',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: touchTarget.min,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  selected: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  pressed: {
    backgroundColor: colors.surfaceMuted,
  },
  disabled: {
    opacity: 0.5,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  text: {
    alignItems: 'center',
  },
});
