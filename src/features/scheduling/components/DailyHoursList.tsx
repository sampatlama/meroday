import { StyleSheet, View } from 'react-native';

import { AppText, Card } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors, radius, spacing } from '@/shared/theme';
import { formatWeekdayShort, todayKey, type DateKey } from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';

export interface DailyHoursListProps {
  entries: readonly { date: DateKey; minutes: number }[];
}

/**
 * Planned hours per day as labelled rows with a proportional bar.
 * Values are always printed as text, so the bars are a visual aid only.
 */
export function DailyHoursList({ entries }: DailyHoursListProps) {
  const { t, locale } = useTranslation();
  const max = Math.max(...entries.map((e) => e.minutes), 1);
  const today = todayKey();

  return (
    <Card padding="lg">
      <View style={styles.list}>
        {entries.map(({ date, minutes }) => {
          const value =
            minutes > 0 ? t('common.hours', { value: formatMinutesAsHours(minutes) }) : '—';
          const weekday = formatWeekdayShort(date, locale).replace('.', '');
          return (
            <View
              key={date}
              style={styles.row}
              accessible
              accessibilityLabel={`${weekday}: ${value}`}
            >
              <AppText
                variant="label"
                tone={date === today ? 'accent' : 'secondary'}
                style={styles.day}
              >
                {weekday}
              </AppText>
              <View style={styles.track}>
                {minutes > 0 ? (
                  <View style={[styles.bar, { width: `${(minutes / max) * 100}%` }]} />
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
  list: {
    gap: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  day: {
    width: 36,
  },
  track: {
    flex: 1,
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    overflow: 'hidden',
  },
  bar: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  value: {
    minWidth: 64,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
});
