import { StyleSheet, View } from 'react-native';

import { AppText, Card } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors, radius, spacing } from '@/shared/theme';
import { formatMinutesAsHours } from '@/shared/utils/duration';

export interface HoursBarEntry {
  key: string;
  label: string;
  minutes: number;
  /** Emphasise (e.g. today / the current week). */
  highlight?: boolean;
}

/**
 * Planned hours as labelled rows with proportional bars. Every value is printed as text,
 * so the bars are a visual aid only (accessible without colour or shape).
 */
export function HoursBarList({
  entries,
  testID,
}: {
  entries: readonly HoursBarEntry[];
  testID?: string;
}) {
  const { t } = useTranslation();
  const max = Math.max(...entries.map((e) => e.minutes), 1);

  return (
    <Card padding="lg" testID={testID}>
      <View style={styles.list}>
        {entries.map(({ key, label, minutes, highlight }) => {
          const value =
            minutes > 0 ? t('common.hours', { value: formatMinutesAsHours(minutes) }) : '—';
          return (
            <View key={key} style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
              <AppText
                variant="label"
                tone={highlight ? 'accent' : 'secondary'}
                style={styles.label}
                numberOfLines={1}
              >
                {label}
              </AppText>
              <View style={styles.track}>
                {minutes > 0 ? (
                  <View
                    style={[
                      styles.bar,
                      !highlight && styles.barMuted,
                      { width: `${(minutes / max) * 100}%` },
                    ]}
                  />
                ) : null}
              </View>
              <AppText variant="label" style={styles.value}>
                {value}
              </AppText>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  label: { width: 76 },
  track: {
    flex: 1,
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  bar: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.accent },
  barMuted: { backgroundColor: colors.accentSubtleStrong },
  value: { minWidth: 64, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
