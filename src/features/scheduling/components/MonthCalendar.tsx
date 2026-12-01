import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors, maxFontSizeMultiplier, radius, spacing } from '@/shared/theme';
import {
  dayOfMonth,
  formatLongDate,
  formatWeekdayShort,
  monthGridDays,
  startOfMonth,
  todayKey,
  type DateKey,
} from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';

export interface MonthCalendarProps {
  /** Any day in the month to show. */
  month: DateKey;
  selectedDay: DateKey;
  onSelectDay: (day: DateKey) => void;
  /** Planned minutes per day (days with shifts). */
  minutesByDay: ReadonlyMap<DateKey, { minutes: number; count: number }>;
  today?: DateKey;
}

/** Monday-first month grid. Days with shifts show their planned hours. */
export function MonthCalendar({
  month,
  selectedDay,
  onSelectDay,
  minutesByDay,
  today = todayKey(),
}: MonthCalendarProps) {
  const { t, locale } = useTranslation();
  const days = monthGridDays(month);
  const monthStart = startOfMonth(month);
  const weeks = Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7));

  return (
    <View style={styles.container} testID="month-calendar">
      <View style={styles.week}>
        {days.slice(0, 7).map((day) => (
          <AppText
            key={day}
            variant="caption"
            tone="muted"
            align="center"
            style={styles.cell}
            maxFontSizeMultiplier={maxFontSizeMultiplier.chrome}
          >
            {formatWeekdayShort(day, locale).replace('.', '')}
          </AppText>
        ))}
      </View>
      {weeks.map((week) => (
        <View key={week[0]} style={styles.week}>
          {week.map((day) => {
            const inMonth = startOfMonth(day) === monthStart;
            const selected = day === selectedDay;
            const isToday = day === today;
            const info = minutesByDay.get(day);
            const label = info
              ? t('employeeShifts.dayWithShifts', {
                  date: formatLongDate(day, locale),
                  count: info.count,
                })
              : formatLongDate(day, locale);
            return (
              <Pressable
                key={day}
                testID={`month-day-${day}`}
                onPress={() => onSelectDay(day)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={label}
                style={[
                  styles.cell,
                  styles.day,
                  info && styles.hasShift,
                  selected && styles.selected,
                  !selected && isToday && styles.today,
                ]}
              >
                <AppText
                  variant="bodyStrong"
                  tone={selected ? 'inverse' : !inMonth ? 'muted' : isToday ? 'accent' : 'primary'}
                  maxFontSizeMultiplier={maxFontSizeMultiplier.chrome}
                >
                  {dayOfMonth(day)}
                </AppText>
                <AppText
                  variant="caption"
                  tone={selected ? 'inverse' : 'secondary'}
                  numberOfLines={1}
                  maxFontSizeMultiplier={maxFontSizeMultiplier.chrome}
                >
                  {info ? formatMinutesAsHours(info.minutes) : ' '}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.xs,
  },
  week: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  cell: {
    flex: 1,
  },
  day: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingVertical: spacing.xs,
  },
  hasShift: {
    backgroundColor: colors.accentSubtle,
  },
  selected: {
    backgroundColor: colors.accent,
  },
  today: {
    borderColor: colors.accent,
  },
});
