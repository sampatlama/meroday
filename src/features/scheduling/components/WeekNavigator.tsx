import { StyleSheet, View } from 'react-native';

import { AppText, IconButton } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { spacing } from '@/shared/theme';
import { addDays, formatDayMonth, type DateKey } from '@/shared/utils/datetime';

export interface WeekNavigatorProps {
  weekStart: DateKey;
  onPrevious: () => void;
  onNext: () => void;
}

/** "‹  30 Nov – 6 Dec  ›" header for week-based schedule views. */
export function WeekNavigator({ weekStart, onPrevious, onNext }: WeekNavigatorProps) {
  const { t, locale } = useTranslation();
  const label = t('schedule.weekRange', {
    start: formatDayMonth(weekStart, locale),
    end: formatDayMonth(addDays(weekStart, 6), locale),
  });
  return (
    <View style={styles.row}>
      <IconButton
        icon="chevron-back"
        accessibilityLabel={t('schedule.previousWeek')}
        onPress={onPrevious}
        testID="week-previous"
      />
      <AppText
        variant="subheading"
        align="center"
        style={styles.label}
        accessibilityLiveRegion="polite"
        testID="week-label"
      >
        {label}
      </AppText>
      <IconButton
        icon="chevron-forward"
        accessibilityLabel={t('schedule.nextWeek')}
        onPress={onNext}
        testID="week-next"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  label: {
    flex: 1,
  },
});
