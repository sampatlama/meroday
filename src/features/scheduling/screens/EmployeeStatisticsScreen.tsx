import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  ErrorState,
  IconButton,
  ListItem,
  Notice,
  Screen,
  ScreenHeader,
  Section,
  SegmentedControl,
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
  dayOfMonth,
  formatDayMonth,
  formatMonthYear,
  formatWeekdayShort,
  startOfMonth,
  startOfWeek,
  todayKey,
  weekDays,
  type DateKey,
} from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';

import { HoursBarList, type HoursBarEntry } from '../components/HoursBarList';
import { TimeBreakdownCard } from '../components/TimeBreakdownCard';
import {
  averagePlannedPaidMinutes,
  dailySeries,
  monthlySeries,
  monthWeekSegments,
  weeklySeries,
  type PeriodTotals,
} from '../domain/workingTime';
import { useShiftsBetween } from '../hooks/useShifts';

type PeriodKind = 'week' | 'month';
const HISTORY = 6;

const periodStart = (kind: PeriodKind, day: DateKey) =>
  kind === 'week' ? startOfWeek(day) : startOfMonth(day);
const shiftPeriod = (kind: PeriodKind, start: DateKey, by: number) =>
  kind === 'week' ? addDays(start, 7 * by) : addMonths(start, by);

/**
 * Employee statistics dashboard: PLANNED working time from the published schedule.
 *
 * - Never actual time worked (no clock-in/out exists) and never a payroll figure; the screen
 *   says so at the top.
 * - Planned paid time = scheduled time − unpaid breaks. Paid breaks are included and shown
 *   separately; elapsed (real) time is used, so DST nights count correctly.
 * - Shifts count towards the Vienna day/week/month in which they start.
 */
export function EmployeeStatisticsScreen() {
  const { t, locale } = useTranslation();
  const today = todayKey();
  const [kind, setKind] = useState<PeriodKind>('week');
  const [anchor, setAnchor] = useState<DateKey>(today);

  const start = periodStart(kind, anchor);
  const currentStart = periodStart(kind, today);
  const isCurrent = start === currentStart;
  const shifts = useShiftsBetween(
    shiftPeriod(kind, start, -(HISTORY - 1)),
    shiftPeriod(kind, start, 1),
    {
      ownOnly: true,
    },
  );

  const stats = useMemo(() => {
    const all = shifts.data ?? [];
    const series =
      kind === 'week' ? weeklySeries(all, start, HISTORY) : monthlySeries(all, start, HISTORY);
    const [current, ...previous] = series;
    const bars: HoursBarEntry[] =
      kind === 'week'
        ? dailySeries(all, weekDays(start)).map((d) => ({
            key: d.start,
            label: `${formatWeekdayShort(d.start, locale).replace('.', '')} ${dayOfMonth(d.start)}`,
            minutes: d.plannedPaidMinutes,
            highlight: d.start === today,
          }))
        : monthWeekSegments(all, start).map((w) => {
            const from = dayOfMonth(w.start);
            const to = dayOfMonth(addDays(w.endExclusive, -1));
            const sep = locale === 'de' ? '.' : '';
            return {
              key: w.start,
              label: from === to ? `${from}${sep}` : `${from}${sep}–${to}${sep}`,
              minutes: w.plannedPaidMinutes,
              highlight: today >= w.start && today < w.endExclusive,
            };
          });
    return { current: current!, previous, bars };
  }, [shifts.data, kind, start, today, locale]);

  const hours = (minutes: number) => t('common.hours', { value: formatMinutesAsHours(minutes) });
  const periodLabel = (p: Pick<PeriodTotals, 'start'>) =>
    kind === 'week'
      ? t('employeeStatistics.weekOf', { date: formatDayMonth(p.start, locale) })
      : formatMonthYear(p.start, locale);
  const c = stats.current;
  const empty = c.shiftCount === 0 && c.invalidShiftCount === 0;

  return (
    <Screen testID="screen-employee-statistics">
      <ScreenHeader
        title={t('employeeStatistics.title')}
        subtitle={t('employeeStatistics.subtitle')}
      />
      <Notice tone="info" message={t('employeeStatistics.disclaimer')} testID="stats-disclaimer" />

      <SegmentedControl<PeriodKind>
        testID="stats-period-kind"
        accessibilityLabel={t('employeeStatistics.title')}
        value={kind}
        onChange={(k) => {
          setKind(k);
          setAnchor(today);
        }}
        options={[
          { value: 'week', label: t('employeeStatistics.periodWeek') },
          { value: 'month', label: t('employeeStatistics.periodMonth') },
        ]}
      />

      <View style={styles.periodNav}>
        <IconButton
          icon="chevron-back"
          accessibilityLabel={t('employeeStatistics.previousPeriod')}
          onPress={() => setAnchor(shiftPeriod(kind, start, -1))}
          testID="stats-prev"
        />
        <View style={styles.periodLabel}>
          <AppText variant="subheading" testID="stats-period-label">
            {periodLabel(c)}
          </AppText>
          {!isCurrent ? (
            <Button
              label={t('employeeStatistics.currentPeriod')}
              variant="ghost"
              size="sm"
              onPress={() => setAnchor(today)}
              testID="stats-current"
            />
          ) : null}
        </View>
        <IconButton
          icon="chevron-forward"
          accessibilityLabel={t('employeeStatistics.nextPeriod')}
          onPress={() => setAnchor(shiftPeriod(kind, start, 1))}
          testID="stats-next"
        />
      </View>

      {shifts.isPending ? (
        <SkeletonCard />
      ) : shifts.isError ? (
        <ErrorState message={t(errorKey(shifts.error))} onRetry={() => shifts.refetch()} />
      ) : (
        <>
          <StatGrid>
            <StatTile
              icon="time-outline"
              label={t('employeeStatistics.plannedPaid')}
              value={hours(c.plannedPaidMinutes)}
              testID="stat-planned-paid"
            />
            <StatTile
              icon="layers-outline"
              label={t('employeeStatistics.shiftCount')}
              value={String(c.shiftCount)}
              testID="stat-shift-count"
            />
            <StatTile
              icon="analytics-outline"
              label={t('employeeStatistics.averagePerShift')}
              value={hours(averagePlannedPaidMinutes(c))}
              testID="stat-average"
            />
            <StatTile
              icon="hourglass-outline"
              label={t('employeeStatistics.scheduledTime')}
              value={hours(c.elapsedMinutes)}
              testID="stat-elapsed"
            />
          </StatGrid>

          {c.invalidShiftCount > 0 ? (
            <Notice
              tone="warning"
              message={t('employeeStatistics.invalidNote', { count: c.invalidShiftCount })}
              testID="stats-invalid"
            />
          ) : null}

          {empty ? (
            <Notice
              tone="info"
              message={t('employeeStatistics.emptyPeriod')}
              testID="stats-empty"
            />
          ) : (
            <Section title={t('employeeStatistics.breakdownTitle')}>
              <TimeBreakdownCard totals={c} />
              {c.overnightShiftCount > 0 ? (
                <Notice
                  tone="info"
                  message={t('employeeStatistics.overnightNote', { count: c.overnightShiftCount })}
                  testID="stats-overnight"
                />
              ) : null}
              {c.clockChangeShiftCount > 0 ? (
                <Notice
                  tone="info"
                  message={t('employeeStatistics.dstNote', { count: c.clockChangeShiftCount })}
                  testID="stats-dst"
                />
              ) : null}
            </Section>
          )}

          <Section
            title={
              kind === 'week' ? t('employeeStatistics.perDay') : t('employeeStatistics.perWeek')
            }
          >
            <HoursBarList entries={stats.bars} testID="stats-bars" />
          </Section>

          <Section
            title={
              kind === 'week'
                ? t('employeeStatistics.weekHistory')
                : t('employeeStatistics.monthHistory')
            }
          >
            <Card padding="lg" style={{ paddingVertical: spacing.xs }}>
              {stats.previous.map((p, i) => (
                <ListItem
                  key={p.start}
                  testID={`${kind}-history-${p.start}`}
                  title={`${periodLabel(p)} · ${hours(p.plannedPaidMinutes)}`}
                  subtitle={
                    p.shiftCount === 0
                      ? t('employeeStatistics.noShifts')
                      : t('employeeStatistics.historyRow', {
                          count: p.shiftCount,
                          average: hours(averagePlannedPaidMinutes(p)),
                        })
                  }
                  onPress={() => setAnchor(p.start)}
                  divider={i < stats.previous.length - 1}
                />
              ))}
            </Card>
          </Section>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  periodNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  periodLabel: { flex: 1, alignItems: 'center' },
});
