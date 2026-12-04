import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Screen,
  ScreenHeader,
  Section,
  SegmentedControl,
  SkeletonCard,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { spacing } from '@/shared/theme';
import {
  addDays,
  addMonths,
  formatLongDate,
  formatMonthYear,
  monthGridDays,
  startOfMonth,
  startOfWeek,
  todayKey,
  weekDays,
  type DateKey,
} from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';

import { MonthCalendar } from '../components/MonthCalendar';
import { ShiftCard } from '../components/ShiftCard';
import { TeamOverlapNote } from '../components/TeamOverlapNote';
import { WeekNavigator } from '../components/WeekNavigator';
import { WeekStrip } from '../components/WeekStrip';
import { shiftsStartingBetween, summarizePlanned } from '../domain/employeeOverview';
import { describeOverlaps } from '../domain/teamOverlap';
import { groupShiftsByDay, totalPlannedMinutes } from '../domain/workingHours';
import { useMyShiftOverlaps, useShiftLabels, useShiftsBetween } from '../hooks/useShifts';

type ViewMode = 'week' | 'month';

/** The employee's own shifts by week or month. The server only returns published shifts. */
export function EmployeeShiftsScreen() {
  const { t, locale } = useTranslation();
  const today = todayKey();
  const [mode, setMode] = useState<ViewMode>('week');
  const [selectedDay, setSelectedDay] = useState<DateKey>(today);
  const weekStart = startOfWeek(selectedDay);
  const monthStart = startOfMonth(selectedDay);

  // Load what the current view shows (the month grid includes adjacent days).
  const grid = useMemo(() => monthGridDays(monthStart), [monthStart]);
  const [from, to] =
    mode === 'week'
      ? [weekStart, addDays(weekStart, 7)]
      : [grid[0] ?? monthStart, addDays(grid[grid.length - 1] ?? monthStart, 1)];
  const shifts = useShiftsBetween(from, to, { ownOnly: true });
  const labels = useShiftLabels();
  // Secondary information: the shifts stay usable while it loads or if it fails.
  const overlaps = useMyShiftOverlaps(from, to);

  const byDay = useMemo(() => groupShiftsByDay(shifts.data ?? []), [shifts.data]);
  const minutesByDay = useMemo(() => {
    const map = new Map<DateKey, { minutes: number; count: number }>();
    for (const [day, list] of byDay) {
      const active = list.filter((s) => s.status !== 'cancelled');
      if (active.length)
        map.set(day, { minutes: totalPlannedMinutes(active), count: active.length });
    }
    return map;
  }, [byDay]);
  const dayShifts = byDay.get(selectedDay) ?? [];
  const hours = (minutes: number) => t('common.hours', { value: formatMinutesAsHours(minutes) });

  const all = shifts.data ?? [];
  const subtitle = !shifts.data
    ? undefined
    : mode === 'week'
      ? `${t('employeeHome.weekHours')}: ${hours(totalPlannedMinutes(all))}`
      : (() => {
          const month = summarizePlanned(
            shiftsStartingBetween(all, monthStart, addMonths(monthStart, 1)),
          );
          return t('employeeShifts.monthTotal', {
            hours: hours(month.plannedMinutes),
            count: month.shiftCount,
          });
        })();

  const goToMonth = (delta: number) => {
    const target = addMonths(monthStart, delta);
    setSelectedDay(startOfMonth(today) === target ? today : target);
  };

  return (
    <Screen testID="screen-employee-shifts">
      <ScreenHeader
        title={t('employeeShifts.title')}
        subtitle={subtitle}
        actions={
          <IconButton
            icon="calendar-outline"
            variant="tonal"
            accessibilityLabel={t('employeeShifts.calendar')}
            onPress={() => router.push('/calendar-sync')}
            testID="open-calendar-sync"
          />
        }
      />
      <SegmentedControl<ViewMode>
        testID="shifts-view-mode"
        accessibilityLabel={t('employeeShifts.view')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'week', label: t('employeeShifts.viewWeek') },
          { value: 'month', label: t('employeeShifts.viewMonth') },
        ]}
      />

      {mode === 'week' ? (
        <>
          <WeekNavigator
            weekStart={weekStart}
            onPrevious={() => setSelectedDay((d) => addDays(d, -7))}
            onNext={() => setSelectedDay((d) => addDays(d, 7))}
          />
          <WeekStrip
            days={weekDays(weekStart)}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            markedDays={new Set(minutesByDay.keys())}
          />
        </>
      ) : (
        <>
          <View style={styles.monthRow}>
            <IconButton
              icon="chevron-back"
              accessibilityLabel={t('employeeShifts.previousMonth')}
              onPress={() => goToMonth(-1)}
              testID="month-previous"
            />
            <AppText
              variant="subheading"
              align="center"
              style={styles.monthLabel}
              accessibilityLiveRegion="polite"
              testID="month-label"
            >
              {formatMonthYear(monthStart, locale)}
            </AppText>
            <IconButton
              icon="chevron-forward"
              accessibilityLabel={t('employeeShifts.nextMonth')}
              onPress={() => goToMonth(1)}
              testID="month-next"
            />
          </View>
          <MonthCalendar
            month={monthStart}
            selectedDay={selectedDay}
            onSelectDay={setSelectedDay}
            minutesByDay={minutesByDay}
            today={today}
          />
        </>
      )}

      <Section title={formatLongDate(selectedDay, locale)}>
        {shifts.isPending ? (
          <SkeletonCard />
        ) : shifts.isError ? (
          <ErrorState message={t(errorKey(shifts.error))} onRetry={() => shifts.refetch()} />
        ) : dayShifts.length > 0 ? (
          dayShifts.map((shift) => (
            <View key={shift.id} style={styles.shift}>
              <ShiftCard
                testID={`shift-${shift.id}`}
                shift={shift}
                positionName={labels.position(shift.positionId)}
                locationName={labels.location(shift.locationId)}
                onPress={() => router.push({ pathname: '/shift/[id]', params: { id: shift.id } })}
              />
              <TeamOverlapNote
                shift={shift}
                testID={`overlap-${shift.id}`}
                overlaps={describeOverlaps(shift, overlaps.data ?? [])}
              />
            </View>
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

const styles = StyleSheet.create({
  shift: {
    gap: spacing.sm,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  monthLabel: {
    flex: 1,
  },
});
