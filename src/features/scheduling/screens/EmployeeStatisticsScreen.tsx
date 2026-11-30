import {
  ErrorState,
  Screen,
  ScreenHeader,
  Section,
  SkeletonCard,
  StatGrid,
  StatTile,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { addDays, startOfWeek, todayKey, weekDays } from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';

import { DailyHoursList } from '../components/DailyHoursList';
import { plannedMinutesByDay } from '../domain/workingHours';
import { useShiftsBetween } from '../hooks/useShifts';

/** Planned working hours from the employee's published shifts (no time tracking). */
export function EmployeeStatisticsScreen() {
  const { t } = useTranslation();
  const weekStart = startOfWeek(todayKey());
  const lastWeekStart = addDays(weekStart, -7);
  const shifts = useShiftsBetween(lastWeekStart, addDays(weekStart, 7), { ownOnly: true });

  // Days are local (Vienna) calendar days; cancelled shifts count as 0.
  const current = plannedMinutesByDay(shifts.data ?? [], weekDays(weekStart));
  const previous = plannedMinutesByDay(shifts.data ?? [], weekDays(lastWeekStart));
  const sum = (entries: { minutes: number }[]) => entries.reduce((a, e) => a + e.minutes, 0);
  const hours = (minutes: number) => t('common.hours', { value: formatMinutesAsHours(minutes) });

  return (
    <Screen testID="screen-employee-statistics">
      <ScreenHeader
        title={t('employeeStatistics.title')}
        subtitle={t('employeeStatistics.subtitle')}
      />
      {shifts.isPending ? (
        <SkeletonCard />
      ) : shifts.isError ? (
        <ErrorState message={t(errorKey(shifts.error))} onRetry={() => shifts.refetch()} />
      ) : (
        <>
          <StatGrid>
            <StatTile
              icon="time-outline"
              label={t('employeeStatistics.thisWeek')}
              value={hours(sum(current))}
            />
            <StatTile
              icon="return-down-back-outline"
              label={t('employeeStatistics.lastWeek')}
              value={hours(sum(previous))}
            />
          </StatGrid>
          <Section title={t('employeeStatistics.perDay')}>
            <DailyHoursList entries={current} />
          </Section>
        </>
      )}
    </Screen>
  );
}
