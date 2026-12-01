import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { firstNameOf, useMyProfile } from '@/features/auth/hooks/useMyProfile';
import { CalendarAttentionNotice } from '@/features/calendar';
import { NotificationPermissionCard } from '@/features/notifications';
import {
  buildAgenda,
  ScheduleChangeList,
  shiftDateKey,
  ShiftCard,
  shiftPhase,
  shiftsStartingBetween,
  summarizePlanned,
  useScheduleChanges,
  useShiftLabels,
  useShiftsBetween,
  type Shift,
} from '@/features/scheduling';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Notice,
  Screen,
  ScreenHeader,
  Section,
  SkeletonCard,
  StatGrid,
  StatTile,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { spacing } from '@/shared/theme';
import {
  addDays,
  addMonths,
  formatLongDate,
  maxDateKey,
  minDateKey,
  startOfMonth,
  startOfWeek,
  todayKey,
  type DateKey,
} from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';
import { greetingPeriod } from '@/shared/utils/greeting';

const UPCOMING_LIMIT = 4;

export function EmployeeHomeScreen() {
  const { t, locale } = useTranslation();
  // Captured once per mount; a live clock is not needed here.
  const [now] = useState(() => new Date());
  const today = todayKey(now);
  const weekStart = startOfWeek(today);
  const monthStart = startOfMonth(today);
  const profile = useMyProfile();
  const firstName = firstNameOf(profile.data?.fullName, profile.data?.email);
  const labels = useShiftLabels();
  const changes = useScheduleChanges(5);

  // From the earlier of week/month start (and yesterday, for night shifts still running)
  // to four weeks ahead. The server only returns the employee's published shifts.
  const from = minDateKey(weekStart, monthStart, addDays(today, -1));
  const to = maxDateKey(addDays(today, 28), addMonths(monthStart, 1));
  const shifts = useShiftsBetween(from, to, { ownOnly: true });

  // Memoized by the React Compiler.
  const all = shifts.data ?? [];
  const agenda = buildAgenda(all, now);
  const view = {
    week: summarizePlanned(shiftsStartingBetween(all, weekStart, addDays(weekStart, 7))),
    month: summarizePlanned(shiftsStartingBetween(all, monthStart, addMonths(monthStart, 1))),
  };

  const dayLabel = (key: DateKey) =>
    key === today
      ? t('common.today')
      : key === addDays(today, 1)
        ? t('common.tomorrow')
        : formatLongDate(key, locale);

  const open = (shift: Shift) => router.push({ pathname: '/shift/[id]', params: { id: shift.id } });
  const card = (shift: Shift, emphasis = false) => (
    <ShiftCard
      testID={`home-shift-${shift.id}`}
      shift={shift}
      emphasis={emphasis}
      positionName={labels.position(shift.positionId)}
      locationName={labels.location(shift.locationId)}
      onPress={() => open(shift)}
      trailingBadge={shiftPhase(shift, now) === 'ongoing' ? t('employeeHome.ongoing') : undefined}
    />
  );
  const hours = (minutes: number) => t('common.hours', { value: formatMinutesAsHours(minutes) });
  // Today's shifts are shown in their own section, so do not repeat them below.
  const todayIds = new Set(agenda.today.map((s) => s.id));
  const [next = null, ...rest] = [agenda.next, ...agenda.later].filter(
    (s): s is Shift => s !== null && !todayIds.has(s.id),
  );
  const later = rest.slice(0, UPCOMING_LIMIT);

  return (
    <Screen testID="screen-employee-home">
      <ScreenHeader
        overline={formatLongDate(today, locale)}
        title={t(`greeting.${greetingPeriod()}`, { name: firstName })}
      />

      <CalendarAttentionNotice />
      <NotificationPermissionCard />

      {shifts.isPending ? (
        <SkeletonCard />
      ) : shifts.isError ? (
        <ErrorState message={t(errorKey(shifts.error))} onRetry={() => shifts.refetch()} />
      ) : (
        <>
          <Section title={t('employeeHome.todayTitle')}>
            {agenda.today.length > 0 ? (
              agenda.today.map((shift) => <View key={shift.id}>{card(shift, true)}</View>)
            ) : (
              <Card variant="tonal" testID="home-day-off">
                <AppText>{t('employeeHome.dayOff')}</AppText>
              </Card>
            )}
          </Section>

          <Section title={t('employeeHome.nextShift')}>
            {next ? (
              <View style={styles.group}>
                <AppText variant="label" tone="accent">
                  {dayLabel(shiftDateKey(next))}
                </AppText>
                {card(next, agenda.today.length === 0)}
              </View>
            ) : (
              <Card>
                <EmptyState
                  compact
                  title={t('employeeHome.noUpcomingTitle')}
                  message={t('employeeHome.noUpcomingMessage')}
                />
              </Card>
            )}
          </Section>

          <StatGrid>
            <StatTile
              icon="time-outline"
              label={t('employeeHome.weekHours')}
              value={hours(view.week.plannedMinutes)}
              testID="home-week-hours"
            />
            <StatTile
              icon="calendar-outline"
              label={t('employeeHome.monthHours')}
              value={hours(view.month.plannedMinutes)}
              testID="home-month-hours"
            />
          </StatGrid>
          <AppText variant="caption" tone="secondary">
            {t('employeeHome.plannedNote')}
          </AppText>

          {later.length > 0 ? (
            <Section title={t('employeeHome.upcoming')}>
              {later.map((shift) => (
                <View key={shift.id} style={styles.group}>
                  <AppText variant="label" tone="secondary">
                    {dayLabel(shiftDateKey(shift))}
                  </AppText>
                  {card(shift)}
                </View>
              ))}
              <Button
                label={t('employeeHome.seeAll')}
                variant="ghost"
                icon="calendar-outline"
                onPress={() => router.push('/employee/shifts')}
              />
            </Section>
          ) : null}
        </>
      )}

      <Section title={t('employeeHome.recentChanges')}>
        {changes.isPending ? (
          <SkeletonCard />
        ) : changes.isError ? (
          <Notice tone="danger" message={t(errorKey(changes.error))} />
        ) : changes.data && changes.data.length > 0 ? (
          <ScheduleChangeList
            changes={changes.data}
            onOpenShift={(id) => router.push({ pathname: '/shift/[id]', params: { id } })}
          />
        ) : (
          <Card variant="outlined">
            <AppText tone="secondary">{t('employeeHome.noChanges')}</AppText>
          </Card>
        )}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: spacing.sm,
  },
});
