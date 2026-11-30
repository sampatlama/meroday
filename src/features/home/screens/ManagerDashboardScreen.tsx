import { router } from 'expo-router';

import { firstNameOf, useMyProfile } from '@/features/auth/hooks/useMyProfile';
import { groupShiftsByDay, ShiftCard, totalPlannedMinutes } from '@/features/scheduling';
import { useShiftLabels, useShiftsBetween } from '@/features/scheduling/hooks/useShifts';
import {
  Card,
  EmptyState,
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
import { addDays, formatLongDate, startOfWeek, todayKey } from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';
import { greetingPeriod } from '@/shared/utils/greeting';

/** Week overview for owners and managers (all locations in their scope). */
export function ManagerDashboardScreen() {
  const { t, locale } = useTranslation();
  const today = todayKey();
  const weekStart = startOfWeek(today);
  const profile = useMyProfile();
  const firstName = firstNameOf(profile.data?.fullName, profile.data?.email);
  const labels = useShiftLabels();

  const shifts = useShiftsBetween(weekStart, addDays(weekStart, 7));
  const active = (shifts.data ?? []).filter((s) => s.status !== 'cancelled');
  const todaysShifts = (groupShiftsByDay(shifts.data ?? []).get(today) ?? []).filter(
    (s) => s.status !== 'cancelled',
  );
  const open = active.filter((s) => s.membershipId === null).length;

  return (
    <Screen testID="screen-manager-dashboard">
      <ScreenHeader
        overline={formatLongDate(today, locale)}
        title={t(`greeting.${greetingPeriod()}`, { name: firstName })}
      />

      {shifts.isPending ? (
        <>
          <SkeletonCard />
          <SkeletonCard />
        </>
      ) : shifts.isError ? (
        <ErrorState message={t(errorKey(shifts.error))} onRetry={() => shifts.refetch()} />
      ) : (
        <>
          <Section title={t('managerDashboard.weekStatusTitle')}>
            <StatGrid>
              <StatTile
                icon="calendar-outline"
                label={t('managerDashboard.statShifts')}
                value={String(active.length)}
              />
              <StatTile
                icon="time-outline"
                label={t('managerDashboard.statHours')}
                value={formatMinutesAsHours(totalPlannedMinutes(active))}
              />
              <StatTile
                icon="people-outline"
                label={t('managerDashboard.statEmployees')}
                value={String(labels.teamSize)}
              />
              <StatTile
                icon="alert-circle-outline"
                label={t('schedule.openShifts')}
                value={String(open)}
                tone={open > 0 ? 'warning' : 'default'}
              />
            </StatGrid>
          </Section>

          <Section title={t('managerDashboard.todayTitle')}>
            {todaysShifts.length === 0 ? (
              <Card>
                <EmptyState
                  compact
                  title={t('managerDashboard.noShiftsTodayTitle')}
                  message={t('managerDashboard.noShiftsTodayMessage')}
                  action={{
                    label: t('tabs.manager.schedule'),
                    onPress: () => router.push('/manager/schedule'),
                  }}
                />
              </Card>
            ) : (
              todaysShifts.map((shift) => (
                <ShiftCard
                  key={shift.id}
                  shift={shift}
                  employeeName={labels.person(shift.membershipId)}
                  positionName={labels.position(shift.positionId)}
                  locationName={labels.location(shift.locationId)}
                />
              ))
            )}
          </Section>
        </>
      )}
    </Screen>
  );
}
