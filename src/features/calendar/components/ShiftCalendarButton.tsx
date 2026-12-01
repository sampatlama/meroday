import { router } from 'expo-router';

import { Button } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';

import { useCalendarSyncStore } from '../store/calendarSyncStore';

/** On the shift detail screen: opens the calendar export with this shift preselected. */
export function ShiftCalendarButton({
  shiftId,
  disabled,
}: {
  shiftId: string;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const exported = useCalendarSyncStore((s) => Boolean(s.records[shiftId]));
  return (
    <Button
      testID="shift-calendar-button"
      label={t(exported ? 'shiftDetail.inCalendar' : 'shiftDetail.addToCalendar')}
      icon={exported ? 'checkmark-circle-outline' : 'calendar-outline'}
      variant={exported ? 'secondary' : 'primary'}
      disabled={disabled}
      fullWidth
      onPress={() =>
        router.push(
          exported ? '/calendar-sync' : { pathname: '/calendar-sync', params: { shiftId } },
        )
      }
    />
  );
}
