import { StyleSheet, View } from 'react-native';

import { AppText, Card } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors, radius, spacing } from '@/shared/theme';
import { formatMinutesAsHours } from '@/shared/utils/duration';

import type { PlannedTotals } from '../domain/workingTime';

/**
 * Shows how planned paid time is derived, so elapsed time and paid time are never confused:
 *   scheduled time − unpaid breaks = planned paid time (paid breaks stay included).
 * The stacked bar repeats the same numbers visually; a legend with text labels makes it
 * readable without colour.
 */
export function TimeBreakdownCard({ totals }: { totals: PlannedTotals }) {
  const { t } = useTranslation();
  const h = (m: number) => t('common.hours', { value: formatMinutesAsHours(m) });
  const total = Math.max(totals.elapsedMinutes, 1);
  const work = totals.plannedOnTaskMinutes;

  const segments = [
    { key: 'work', minutes: work, style: styles.work, label: t('employeeStatistics.legendWork') },
    {
      key: 'paid',
      minutes: totals.paidBreakMinutes,
      style: styles.paid,
      label: t('employeeStatistics.legendPaidBreak'),
    },
    {
      key: 'unpaid',
      minutes: totals.unpaidBreakMinutes,
      style: styles.unpaid,
      label: t('employeeStatistics.legendUnpaidBreak'),
    },
  ];

  return (
    <Card padding="lg" testID="stats-breakdown">
      <View
        style={styles.bar}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {segments.map((s) =>
          s.minutes > 0 ? (
            <View key={s.key} style={[s.style, { flex: s.minutes / total }]} />
          ) : null,
        )}
      </View>
      <View style={styles.legend}>
        {segments.map((s) => (
          <View key={s.key} style={styles.legendItem}>
            <View style={[styles.swatch, s.style]} />
            <AppText variant="caption" tone="secondary">
              {s.label}
            </AppText>
          </View>
        ))}
      </View>

      <View style={styles.rows}>
        <Row
          label={t('employeeStatistics.scheduledTime')}
          value={h(totals.elapsedMinutes)}
          testID="breakdown-elapsed"
        />
        <Row
          label={t('employeeStatistics.unpaidBreaks')}
          value={`− ${h(totals.unpaidBreakMinutes)}`}
          testID="breakdown-unpaid"
        />
        <View style={styles.divider} />
        <Row
          label={t('employeeStatistics.plannedPaid')}
          value={h(totals.plannedPaidMinutes)}
          strong
          testID="breakdown-paid"
        />
        <Row
          label={t('employeeStatistics.paidBreaks')}
          value={h(totals.paidBreakMinutes)}
          muted
          testID="breakdown-paid-breaks"
        />
        <Row
          label={t('employeeStatistics.onTask')}
          value={h(totals.plannedOnTaskMinutes)}
          muted
          testID="breakdown-on-task"
        />
      </View>
    </Card>
  );
}

function Row({
  label,
  value,
  strong,
  muted,
  testID,
}: {
  label: string;
  value: string;
  strong?: boolean;
  muted?: boolean;
  testID?: string;
}) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`} testID={testID}>
      <AppText
        variant={strong ? 'subheading' : 'body'}
        tone={muted ? 'secondary' : 'primary'}
        style={styles.rowLabel}
      >
        {label}
      </AppText>
      <AppText
        variant={strong ? 'subheading' : 'body'}
        tone={muted ? 'secondary' : 'primary'}
        style={styles.rowValue}
      >
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    height: 14,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: colors.surfaceMuted,
  },
  work: { backgroundColor: colors.accent },
  paid: { backgroundColor: colors.accentSubtleStrong },
  unpaid: { backgroundColor: colors.warning },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  rows: { marginTop: spacing.lg, gap: spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  rowLabel: { flex: 1 },
  rowValue: { fontVariant: ['tabular-nums'] },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: spacing.xs,
  },
});
