import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { firstNameOf, useMyProfile } from '@/features/auth/hooks/useMyProfile';
import { shiftDateKey, ShiftCard, totalPlannedMinutes } from '@/features/scheduling';
import { useShiftLabels, useShiftsBetween } from '@/features/scheduling/hooks/useShifts';
import {
  AppText,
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
import { spacing } from '@/shared/theme';
import {
  addDays,
  formatLongDate,
  startOfWeek,
  todayKey,
  type DateKey,
} from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';
import { greetingPeriod } from '@/shared/utils/greeting';

export function EmployeeHomeScreen() {
  const { t, locale } = useTranslation();
  // Captured once per mount; a live clock is not needed here.
  const [now] = useState(() => Date.now());
  const today = todayKey(new Date(now));
  const weekStart = startOfWeek(today);
  const profile = useMyProfile();
  const firstName = firstNameOf(profile.data?.fullName, profile.data?.email);
  const labels = useShiftLabels();

  // This week and next: the server returns only the employee's published shifts.
  const shifts = useShiftsBetween(weekStart, addDays(weekStart, 14), { ownOnly: true });
  const active = (shifts.data ?? []).filter((s) => s.status !== 'cancelled');
  const thisWeek = active.filter((s) => shiftDateKey(s) < addDays(weekStart, 7));
  const upcoming = active
    .filter((s) => Date.parse(s.endsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const [nextShift, ...later] = upcoming;

  const dayLabel = (key: DateKey) =>
    key === today
      ? t('common.today')
      : key === addDays(today, 1)
        ? t('common.tomorrow')
        : formatLongDate(key, locale);

  const card = (shift: (typeof upcoming)[number], emphasis = false) => (
    <ShiftCard
      shift={shift}
      emphasis={emphasis}
      positionName={labels.position(shift.positionId)}
      locationName={labels.location(shift.locationId)}
    />
  );

  return (
    <Screen testID="screen-employee-home">
      <ScreenHeader
        overline={formatLongDate(today, locale)}
        title={t(`greeting.${greetingPeriod()}`, { name: firstName })}
      />

      {shifts.isPending ? (
        <SkeletonCard />
      ) : shifts.isError ? (
        <ErrorState message={t(errorKey(shifts.error))} onRetry={() => shifts.refetch()} />
      ) : (
        <>
          <Section title={t('employeeHome.nextShift')}>
            {nextShift ? (
              <View style={styles.group}>
                <AppText variant="label" tone="accent">
                  {dayLabel(shiftDateKey(nextShift))}
                </AppText>
                {card(nextShift, true)}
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
              value={t('common.hours', {
                value: formatMinutesAsHours(totalPlannedMinutes(thisWeek)),
              })}
            />
            <StatTile
              icon="calendar-outline"
              label={t('employeeStatistics.shiftsThisWeek')}
              value={String(thisWeek.length)}
            />
          </StatGrid>

          {later.length > 0 ? (
            <Section title={t('employeeHome.upcoming')}>
              {later.slice(0, 3).map((shift) => (
                <View key={shift.id} style={styles.group}>
                  <AppText variant="label" tone="secondary">
                    {dayLabel(shiftDateKey(shift))}
                  </AppText>
                  {card(shift)}
                </View>
              ))}
            </Section>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: {
    gap: spacing.sm,
  },
});
