import { Badge, Card, Icon, ListItem, type IconName } from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors } from '@/shared/theme';
import { formatDateTime, formatShortDate, formatTime } from '@/shared/utils/datetime';

import { timesChanged, type ScheduleChange } from '../domain/scheduleChanges';

const ICONS: Record<ScheduleChange['kind'], IconName> = {
  published: 'megaphone-outline',
  created: 'add-circle-outline',
  updated: 'create-outline',
  cancelled: 'close-circle-outline',
  assigned: 'person-add-outline',
  unassigned: 'person-remove-outline',
};

export interface ScheduleChangeListProps {
  changes: readonly ScheduleChange[];
  onOpenShift?: (shiftId: string) => void;
}

/** Recent schedule changes, phrased in the current language from typed change data. */
export function ScheduleChangeList({ changes, onOpenShift }: ScheduleChangeListProps) {
  const { t, locale } = useTranslation();

  const range = (start: string | null, end: string | null) =>
    start && end
      ? t('shift.timeRange', {
          start: formatDateTime(new Date(start), locale),
          end: formatTime(new Date(end), locale),
        })
      : '';

  return (
    <Card padding="lg" testID="schedule-changes">
      {changes.map((change, i) => {
        const when = range(change.startsAt, change.endsAt);
        const title =
          change.kind === 'published'
            ? t('scheduleChange.published', {
                date: change.weekStart ? formatShortDate(change.weekStart, locale) : '',
              })
            : change.kind === 'updated' && timesChanged(change)
              ? t('scheduleChange.moved', {
                  from: range(change.previousStartsAt, change.previousEndsAt),
                  when,
                })
              : t(`scheduleChange.${change.kind}`, { when });
        const openable =
          onOpenShift &&
          change.shiftId &&
          change.kind !== 'unassigned' &&
          change.kind !== 'published';
        return (
          <ListItem
            key={change.id}
            testID={`schedule-change-${change.id}`}
            title={title}
            subtitle={formatDateTime(new Date(change.createdAt), locale)}
            leading={<Icon name={ICONS[change.kind]} size={22} color={colors.textSecondary} />}
            trailing={
              change.read ? undefined : <Badge label={t('scheduleChange.unread')} tone="accent" />
            }
            onPress={openable ? () => onOpenShift(change.shiftId!) : undefined}
            divider={i < changes.length - 1}
          />
        );
      })}
    </Card>
  );
}
