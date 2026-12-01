import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  ListItem,
  Notice,
  Screen,
  Section,
  SkeletonCard,
  type BadgeTone,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { colors, spacing } from '@/shared/theme';
import { formatLongDate, formatTime } from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';

import { describeShift, shiftPhase } from '../domain/employeeOverview';
import { useShift } from '../hooks/useEmployeeSchedule';
import { useShiftLabels } from '../hooks/useShifts';

export interface ShiftDetailScreenProps {
  shiftId: string;
  /** Calendar export control, provided by the calendar feature. */
  calendarAction?: ReactNode;
}

/** Everything about one of the employee's shifts. Times are Europe/Vienna. */
export function ShiftDetailScreen({ shiftId, calendarAction }: ShiftDetailScreenProps) {
  const { t, locale } = useTranslation();
  const shift = useShift(shiftId);
  const labels = useShiftLabels();

  if (shift.isPending) {
    return (
      <Screen testID="screen-shift-detail" edges={['bottom']}>
        <SkeletonCard />
      </Screen>
    );
  }
  if (shift.isError) {
    return (
      <Screen testID="screen-shift-detail" edges={['bottom']}>
        <ErrorState message={t(errorKey(shift.error))} onRetry={() => shift.refetch()} />
      </Screen>
    );
  }
  if (!shift.data) {
    return (
      <Screen testID="screen-shift-detail" centered edges={['bottom']}>
        <EmptyState
          icon="help-circle-outline"
          title={t('shiftDetail.notFoundTitle')}
          message={t('shiftDetail.notFoundMessage')}
        />
      </Screen>
    );
  }

  const data = shift.data;
  const details = describeShift(data);
  const cancelled = data.status === 'cancelled';
  const phase = shiftPhase(data, new Date());
  const hours = (minutes: number) => t('common.hours', { value: formatMinutesAsHours(minutes) });
  const time = (iso: string) => formatTime(new Date(iso), locale);
  const status: { label: string; tone: BadgeTone } = cancelled
    ? { label: t('schedule.cancelled'), tone: 'danger' }
    : phase === 'ongoing'
      ? { label: t('shiftDetail.statusOngoing'), tone: 'success' }
      : phase === 'finished'
        ? { label: t('shiftDetail.statusFinished'), tone: 'neutral' }
        : { label: t('shiftDetail.statusUpcoming'), tone: 'accent' };

  return (
    <Screen testID="screen-shift-detail" edges={['bottom']}>
      <Card>
        <View style={styles.hero}>
          <Badge label={status.label} tone={status.tone} />
          <AppText variant="label" tone="secondary">
            {formatLongDate(details.startDay, locale)}
          </AppText>
          <AppText
            variant="title"
            testID="shift-detail-time"
            style={cancelled ? styles.strike : undefined}
          >
            {t('shift.timeRange', { start: time(data.startsAt), end: time(data.endsAt) })}
          </AppText>
          {details.overnight ? (
            <AppText variant="caption" tone="accent" testID="shift-detail-overnight">
              {t('shiftDetail.endsNextDay', { date: formatLongDate(details.endDay, locale) })}
            </AppText>
          ) : null}
        </View>
      </Card>

      {details.clockChangeMinutes !== 0 ? (
        <Notice
          tone="info"
          testID="shift-detail-dst"
          message={t(
            details.clockChangeMinutes > 0 ? 'shiftDetail.clockForward' : 'shiftDetail.clockBack',
          )}
        />
      ) : null}

      <Card padding="lg" style={styles.list}>
        <ListItem
          title={t('shiftDetail.workplace')}
          subtitle={labels.location(data.locationId) ?? t('shiftDetail.notSpecified')}
          leading={<Icon name="storefront-outline" size={22} />}
          divider
        />
        <ListItem
          title={t('shiftDetail.position')}
          subtitle={labels.position(data.positionId) ?? t('shiftDetail.notSpecified')}
          leading={<Icon name="briefcase-outline" size={22} />}
          divider
        />
        <ListItem
          title={t('shiftDetail.shiftLength')}
          subtitle={hours(details.spanMinutes)}
          leading={<Icon name="hourglass-outline" size={22} />}
          divider
        />
        <ListItem
          title={t('shiftDetail.plannedTime')}
          subtitle={hours(details.plannedMinutes)}
          leading={<Icon name="time-outline" size={22} />}
          testID="shift-detail-planned"
        />
      </Card>
      <AppText variant="caption" tone="secondary">
        {t('shiftDetail.plannedHint')}
      </AppText>

      <Section title={t('shiftDetail.breaks')}>
        <Card padding="lg" style={styles.list}>
          {data.breaks.length === 0 ? (
            <AppText tone="secondary" style={styles.empty}>
              {t('shiftDetail.noBreaks')}
            </AppText>
          ) : (
            data.breaks.map((b, i) => (
              <ListItem
                key={b.id ?? i}
                title={t(b.isPaid ? 'shiftDetail.breakPaid' : 'shiftDetail.breakUnpaid', {
                  start: time(b.startsAt),
                  end: time(b.endsAt),
                })}
                leading={<Icon name="cafe-outline" size={22} color={colors.textSecondary} />}
                divider={i < data.breaks.length - 1}
              />
            ))
          )}
        </Card>
      </Section>

      {data.notes ? (
        <Section title={t('shiftDetail.notes')}>
          <Card variant="outlined">
            <AppText testID="shift-detail-notes">{data.notes}</AppText>
          </Card>
        </Section>
      ) : null}

      {calendarAction}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: {
    gap: spacing.xs,
    alignItems: 'flex-start',
  },
  strike: {
    textDecorationLine: 'line-through',
  },
  list: {
    paddingVertical: spacing.xs,
  },
  empty: {
    paddingVertical: spacing.md,
  },
});
