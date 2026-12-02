import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { spacing } from '@/shared/theme';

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
  return (
    <Card testID={testID} padding="lg" style={[styles.tile, wide && styles.wide]}>
      <View accessible accessibilityLabel={`${label}: ${value}`} style={styles.inner}>
        <AppText variant="title" tone={warning ? 'warning' : 'primary'}>
          {value}
        </AppText>
        <AppText variant="caption" tone="secondary">
          {label}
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
    gap: spacing.xs,
  },
  wide: { flexBasis: '100%' },
});
