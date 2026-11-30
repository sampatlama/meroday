import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors, radius, spacing } from '@/shared/theme';

import { AppText } from './AppText';
import { Card } from './Card';
import { Icon, type IconName } from './Icon';

export interface StatTileProps {
  label: string;
  value: string;
  icon?: IconName;
  /** Emphasise when the value needs attention (e.g. unpublished shifts). */
  tone?: 'default' | 'warning';
  testID?: string;
}

/** A single metric. Use inside `StatGrid` for a two-column layout. */
export function StatTile({ label, value, icon, tone = 'default', testID }: StatTileProps) {
  const warning = tone === 'warning';
  return (
    <Card testID={testID} padding="lg" style={styles.tile}>
      <View accessible accessibilityLabel={`${label}: ${value}`} style={styles.inner}>
        {icon ? (
          <View style={[styles.iconWrap, warning && styles.iconWarning]}>
            <Icon name={icon} size={18} color={warning ? colors.warning : colors.accent} />
          </View>
        ) : null}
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
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    backgroundColor: colors.accentSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  iconWarning: {
    backgroundColor: colors.warningSubtle,
  },
});
