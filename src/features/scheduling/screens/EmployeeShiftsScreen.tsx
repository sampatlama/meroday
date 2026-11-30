import { useMemo } from 'react';

import {
  Card,
  EmptyState,
  ErrorState,
  Screen,
  ScreenHeader,
  Section,
  SkeletonCard,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { addDays, formatLongDate } from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';

import { ShiftCard } from '../components/ShiftCard';
import { WeekNavigator } from '../components/WeekNavigator';
import { WeekStrip } from '../components/WeekStrip';
import { groupShiftsByDay, totalPlannedMinutes } from '../domain/workingHours';
import { useShiftLabels, useShiftsBetween } from '../hooks/useShifts';
import { useWeekSelection } from '../hooks/useWeekSelection';

/** The employee's own shifts. The server only returns shifts of published schedules. */
export function EmployeeShiftsScreen() {
  const { t, locale } = useTranslation();
  const { selectedDay, setSelectedDay, weekStart, days, goToPreviousWeek, goToNextWeek } =
    useWeekSelection();
  const shifts = useShiftsBetween(weekStart, addDays(weekStart, 7), { ownOnly: true });
  const labels = useShiftLabels();

  const byDay = useMemo(() => groupShiftsByDay(shifts.data ?? []), [shifts.data]);
  const dayShifts = byDay.get(selectedDay) ?? [];
  const weekTotal = t('common.hours', {
    value: formatMinutesAsHours(totalPlannedMinutes(shifts.data ?? [])),
  });

  return (
    <Screen testID="screen-employee-shifts">
      <ScreenHeader
        title={t('employeeShifts.title')}
        subtitle={shifts.data ? `${t('employeeHome.weekHours')}: ${weekTotal}` : undefined}
      />
      <WeekNavigator weekStart={weekStart} onPrevious={goToPreviousWeek} onNext={goToNextWeek} />
      <WeekStrip
        days={days}
        selectedDay={selectedDay}
        onSelectDay={setSelectedDay}
        markedDays={new Set(byDay.keys())}
      />
      <Section title={formatLongDate(selectedDay, locale)}>
        {shifts.isPending ? (
          <SkeletonCard />
        ) : shifts.isError ? (
          <ErrorState message={t(errorKey(shifts.error))} onRetry={() => shifts.refetch()} />
        ) : dayShifts.length > 0 ? (
          dayShifts.map((shift) => (
            <ShiftCard
              key={shift.id}
              shift={shift}
              positionName={labels.position(shift.positionId)}
              locationName={labels.location(shift.locationId)}
            />
          ))
        ) : (
          <Card>
            <EmptyState
              compact
              icon="cafe-outline"
              title={t('employeeShifts.emptyDayTitle')}
              message={t('employeeShifts.emptyDayMessage')}
            />
          </Card>
        )}
      </Section>
    </Screen>
  );
}
