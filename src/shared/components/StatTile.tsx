import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, spacing, useIsWideLayout } from '@/shared/theme';

import { AppText } from './AppText';
import { Card } from './Card';

export interface StatTileProps {
  label: string;
  value: string;
  /** Spans the full row; use for the one figure that matters most. */
  wide?: boolean;
  /** Emphasise when the value needs attention (e.g. unpublished shifts). */
  tone?: 'default' | 'warning';
  testID?: string;
}

/** A single metric. Use inside `StatGrid` for a two-column layout. */
export function StatTile({ label, value, wide = false, tone = 'default', testID }: StatTileProps) {
  const warning = tone === 'warning';
  // On wide screens every tile fits on one row, so `wide` only applies to phones.
  const wideLayout = useIsWideLayout();
  return (
    <Card
      testID={testID}
      padding="lg"
      style={[styles.tile, wideLayout ? styles.quarter : wide && styles.wide]}
    >
      <View accessible accessibilityLabel={`${label}: ${value}`} style={styles.inner}>
        <View style={styles.labelRow}>
          {warning ? <View style={styles.warningDot} /> : null}
          <AppText variant="caption" tone="muted" style={styles.label}>
            {label}
          </AppText>
        </View>
        <AppText variant="title" tone={warning ? 'warning' : 'primary'} style={styles.value}>
          {value}
        </AppText>
      </View>
    </Card>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
  },
  inner: {
    gap: spacing.sm,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs + spacing.xxs,
  },
  label: {
    flexShrink: 1,
  },
  warningDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.warning,
  },
  // Tabular figures keep numbers from jittering as values change.
  value: {
    fontVariant: ['tabular-nums'],
  },
  wide: { flexBasis: '100%' },
  quarter: { flexBasis: '22%' },
});
