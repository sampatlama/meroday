import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, Notice } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { spacing } from '@/shared/theme';

import { useCalendarSync } from '../hooks/useCalendarSync';

/**
 * Shown when exported calendar events are out of date and were not updated automatically:
 * either automatic updates are off, or the user edited the events in their calendar app.
 */
export function CalendarAttentionNotice() {
  const { t } = useTranslation();
  const sync = useCalendarSync();
  if (!sync.ready || Object.keys(sync.records).length === 0) return null;

  const pending = sync.autoUpdate
    ? sync.conflictShiftIds.length
    : sync.plan().actions.filter((a) => a.type !== 'create').length;
  if (pending === 0) return null;

  return (
    <View style={styles.box} testID="calendar-attention">
      <Notice tone="warning" message={t('calendarSync.pendingBanner', { count: pending })} />
      <Button
        label={t('calendarSync.review')}
        variant="secondary"
        size="sm"
        icon="calendar-outline"
        onPress={() => router.push('/calendar-sync')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: spacing.sm,
  },
});
