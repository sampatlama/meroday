import { StyleSheet, View } from 'react-native';

import { AppText, Badge, Card, Icon, type IconName } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors, radius, spacing } from '@/shared/theme';
import { formatTime } from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';

import type { Shift } from '../domain/types';
import { safePlannedMinutes, unpaidBreakMinutes } from '../domain/workingHours';

export interface ShiftCardProps {
  shift: Shift;
  /** Shown in manager views; omitted in the employee's own view. */
  employeeName?: string;
  positionName?: string;
  locationName?: string;
  /** Show cancelled/open badges. */
  showStatus?: boolean;
  /** Larger emphasis for "next shift" style highlights. */
  emphasis?: boolean;
  /** Makes the card open the shift (e.g. the detail screen). */
  onPress?: () => void;
  /** Extra badge, e.g. "In calendar". */
  trailingBadge?: string;
  testID?: string;
}

export function ShiftCard({
  shift,
  employeeName,
  positionName,
  locationName,
  showStatus = true,
  emphasis = false,
  onPress,
  trailingBadge,
  testID,
}: ShiftCardProps) {
  const { t, locale } = useTranslation();
  const timeRange = t('shift.timeRange', {
    start: formatTime(new Date(shift.startsAt), locale),
    end: formatTime(new Date(shift.endsAt), locale),
  });
  const hours = t('common.hours', { value: formatMinutesAsHours(safePlannedMinutes(shift)) });
  const breakMinutes = unpaidBreakMinutes(shift.breaks);
  const cancelled = shift.status === 'cancelled';
  const open = shift.membershipId === null;

  return (
    <Card
      testID={testID}
      padding="none"
      variant={emphasis ? 'elevated' : 'outlined'}
      onPress={onPress}
      accessibilityLabel={
        onPress
          ? [
              timeRange,
              positionName,
              locationName,
              hours,
              cancelled ? t('schedule.cancelled') : null,
            ]
              .filter(Boolean)
              .join(', ')
          : undefined
      }
    >
      <View style={[styles.row, cancelled && styles.cancelled]}>
        <View style={[styles.rail, open && styles.railOpen, cancelled && styles.railCancelled]} />
        <View style={styles.body}>
          <View style={styles.header}>
            <AppText
              variant={emphasis ? 'heading' : 'subheading'}
              style={[styles.time, cancelled && styles.strike]}
            >
              {timeRange}
            </AppText>
            {showStatus && cancelled ? (
              <Badge label={t('schedule.cancelled')} tone="danger" />
            ) : null}
            {showStatus && open && !cancelled ? (
              <Badge label={t('schedule.openShifts')} tone="warning" />
            ) : null}
            {trailingBadge ? <Badge label={trailingBadge} tone="accent" /> : null}
          </View>
          {employeeName ? <AppText variant="bodyStrong">{employeeName}</AppText> : null}
          <View style={styles.meta}>
            {positionName ? <MetaItem icon="briefcase-outline" text={positionName} /> : null}
            {locationName ? <MetaItem icon="location-outline" text={locationName} /> : null}
            <MetaItem icon="time-outline" text={hours} />
            {breakMinutes > 0 ? (
              <MetaItem
                icon="cafe-outline"
                text={t('shift.breakMinutes', { minutes: breakMinutes })}
              />
            ) : null}
          </View>
          {shift.notes ? (
            <AppText variant="caption" tone="secondary">
              {shift.notes}
            </AppText>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

function MetaItem({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.metaItem}>
      <Icon name={icon} size={14} color={colors.textMuted} />
      <AppText variant="caption" tone="secondary">
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
  },
  cancelled: {
    opacity: 0.6,
  },
  rail: {
    width: 3,
    backgroundColor: colors.accent,
    borderTopLeftRadius: radius.lg,
    borderBottomLeftRadius: radius.lg,
  },
  railOpen: {
    backgroundColor: colors.warning,
  },
  railCancelled: {
    backgroundColor: colors.textDisabled,
  },
  body: {
    flex: 1,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  time: {
    flexShrink: 1,
  },
  strike: {
    textDecorationLine: 'line-through',
  },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.md,
    rowGap: spacing.xs,
    marginTop: spacing.xs,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
});
