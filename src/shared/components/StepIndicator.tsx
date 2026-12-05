import { StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/shared/theme';

import { AppText } from './AppText';

export interface StepIndicatorProps {
  current: number;
  total: number;
  label: string;
}

/** "Step 2 of 4" with a segmented progress bar. */
export function StepIndicator({ current, total, label }: StepIndicatorProps) {
  return (
    <View
      style={styles.container}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 1, max: total, now: current }}
    >
      <AppText variant="overline" tone="muted">
        {label}
      </AppText>
      <View style={styles.track}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={[styles.segment, i < current && styles.done]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  track: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  segment: {
    flex: 1,
    height: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
  },
  done: {
    backgroundColor: colors.accent,
  },
});
