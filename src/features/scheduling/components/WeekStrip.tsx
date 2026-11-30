import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors, maxFontSizeMultiplier, radius, spacing, touchTarget } from '@/shared/theme';
import {
  dayOfMonth,
  formatLongDate,
  formatWeekdayShort,
  todayKey,
  type DateKey,
} from '@/shared/utils/datetime';

export interface WeekStripProps {
  days: readonly DateKey[];
  selectedDay: DateKey;
  onSelectDay: (day: DateKey) => void;
  /** Days that have at least one shift get a dot. */
  markedDays?: ReadonlySet<DateKey>;
  today?: DateKey;
}

/** Seven-day selector. Selected day is filled with the accent; today is outlined. */
export function WeekStrip({
  days,
  selectedDay,
  onSelectDay,
  markedDays,
  today = todayKey(),
}: WeekStripProps) {
  const { locale } = useTranslation();
  return (
    <View style={styles.row} accessibilityRole="tablist">
      {days.map((day) => {
        const selected = day === selectedDay;
        const isToday = day === today;
        const marked = markedDays?.has(day) ?? false;
        const textTone = selected ? 'inverse' : isToday ? 'accent' : 'primary';
        return (
          <Pressable
            key={day}
            testID={`week-day-${day}`}
            onPress={() => onSelectDay(day)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={formatLongDate(day, locale)}
            style={[styles.day, selected && styles.selected, !selected && isToday && styles.today]}
          >
            <AppText
              variant="caption"
              tone={selected ? 'inverse' : 'muted'}
              numberOfLines={1}
              maxFontSizeMultiplier={maxFontSizeMultiplier.chrome}
            >
              {formatWeekdayShort(day, locale).replace('.', '')}
            </AppText>
            <AppText
              variant="bodyStrong"
              tone={textTone}
              maxFontSizeMultiplier={maxFontSizeMultiplier.chrome}
            >
              {dayOfMonth(day)}
            </AppText>
            <View
              style={[
                styles.dot,
                marked && { backgroundColor: selected ? colors.onAccent : colors.accent },
              ]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  day: {
    flex: 1,
    minHeight: touchTarget.comfortable + spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingVertical: spacing.sm,
  },
  selected: {
    backgroundColor: colors.accent,
  },
  today: {
    borderColor: colors.accent,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'transparent',
  },
});
