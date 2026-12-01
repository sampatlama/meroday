import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { shiftDateKey } from '@/features/scheduling';
import {
  AppText,
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  ListItem,
  Notice,
  OptionList,
  Screen,
  Section,
  SegmentedControl,
  SkeletonCard,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { colors, spacing } from '@/shared/theme';
import { formatDateTime, formatLongDate, formatTime } from '@/shared/utils/datetime';

import { openSystemSettings } from '../api/deviceCalendar';
import { countActions, type SyncResult } from '../domain/sync';
import { useCalendarSync } from '../hooks/useCalendarSync';

export interface CalendarSyncScreenProps {
  /** Shift to preselect for export (e.g. coming from the shift detail screen). */
  initialShiftId?: string;
}

const toggle = (set: ReadonlySet<string>, id: string) => {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
};

/**
 * Calendar export controls. Nothing is written until the user taps "Apply changes",
 * and only events Meroday created are ever updated or removed.
 */
export function CalendarSyncScreen({ initialShiftId }: CalendarSyncScreenProps) {
  const { t, locale } = useTranslation();
  const sync = useCalendarSync();
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(initialShiftId ? [initialShiftId] : []),
  );
  const [toRemove, setToRemove] = useState<ReadonlySet<string>>(new Set());
  const [results, setResults] = useState<SyncResult[] | null>(null);

  const access = sync.access.data;
  // Captured once per mount: only a cut-off for "upcoming".
  const [now] = useState(() => Date.now());
  const upcoming = (sync.shifts.data ?? []).filter(
    (s) => s.status !== 'cancelled' && Date.parse(s.endsAt) > now,
  );
  const plan = sync.ready
    ? sync.plan({ exportShiftIds: selected, removeShiftIds: toRemove })
    : null;
  const counts = plan ? countActions(plan) : null;
  const conflicts = sync.conflictShiftIds;

  const when = (startsAt: string, endsAt: string) =>
    `${formatLongDate(shiftDateKey({ startsAt }), locale)}, ${t('shift.timeRange', {
      start: formatTime(new Date(startsAt), locale),
      end: formatTime(new Date(endsAt), locale),
    })}`;

  const run = (input: Parameters<typeof sync.apply.mutate>[0]) =>
    sync.apply.mutate(input, {
      onSuccess: (r) => {
        setResults(r);
        setSelected(new Set());
        setToRemove(new Set());
      },
    });

  if (sync.access.isPending) {
    return (
      <Screen testID="screen-calendar-sync" edges={['bottom']}>
        <SkeletonCard />
      </Screen>
    );
  }

  if (!access || access.status === 'unavailable') {
    return (
      <Screen testID="screen-calendar-sync" centered edges={['bottom']}>
        <EmptyState
          icon="calendar-outline"
          title={t('calendarSync.unavailableTitle')}
          message={t('calendarSync.unavailableMessage')}
        />
      </Screen>
    );
  }

  if (access.status !== 'granted') {
    const denied = access.status === 'denied';
    return (
      <Screen testID="screen-calendar-sync" edges={['bottom']}>
        <AppText tone="secondary">{t('calendarSync.subtitle')}</AppText>
        <Card>
          <View style={styles.stack}>
            <Icon
              name={denied ? 'lock-closed-outline' : 'calendar-outline'}
              size={32}
              color={denied ? colors.danger : colors.accent}
            />
            <AppText variant="heading">
              {t(denied ? 'calendarSync.deniedTitle' : 'calendarSync.permissionTitle')}
            </AppText>
            <AppText tone="secondary" testID="calendar-access-message">
              {t(denied ? 'calendarSync.deniedMessage' : 'calendarSync.permissionMessage')}
            </AppText>
            {denied ? (
              <Button
                testID="calendar-open-settings"
                label={t('calendarSync.openSettings')}
                icon="settings-outline"
                onPress={() => void openSystemSettings()}
                fullWidth
              />
            ) : null}
            {!denied || access.canAskAgain ? (
              <Button
                testID="calendar-request-access"
                label={t(denied ? 'calendarSync.askAgain' : 'calendarSync.allow')}
                variant={denied ? 'secondary' : 'primary'}
                loading={sync.requestAccess.isPending}
                onPress={() => sync.requestAccess.mutate()}
                fullWidth
              />
            ) : null}
          </View>
        </Card>
      </Screen>
    );
  }

  const calendars = sync.calendars.data ?? [];
  const resultCount = (outcomes: SyncResult['outcome'][]) =>
    (results ?? []).filter((r) => outcomes.includes(r.outcome)).length;

  return (
    <Screen testID="screen-calendar-sync" edges={['bottom']}>
      <AppText tone="secondary">{t('calendarSync.subtitle')}</AppText>

      <Section title={t('calendarSync.calendar')}>
        {sync.calendars.isPending ? (
          <SkeletonCard />
        ) : calendars.length === 0 ? (
          <Notice tone="warning" message={t('calendarSync.noCalendars')} />
        ) : (
          <>
            <AppText variant="caption" tone="secondary">
              {t('calendarSync.calendarHint')}
            </AppText>
            <OptionList<string>
              testID="calendar-picker"
              accessibilityLabel={t('calendarSync.calendar')}
              value={sync.calendarId}
              onChange={(id) => void sync.setCalendar(id)}
              options={calendars.map((c) => ({
                value: c.id,
                label: c.title,
                description: [c.sourceName, c.isPrimary ? t('calendarSync.primary') : null]
                  .filter(Boolean)
                  .join(' · '),
              }))}
            />
          </>
        )}
      </Section>

      <Section title={t('calendarSync.autoUpdate')}>
        <SegmentedControl<'on' | 'off'>
          testID="calendar-auto-update"
          accessibilityLabel={t('calendarSync.autoUpdate')}
          value={sync.autoUpdate ? 'on' : 'off'}
          onChange={(v) => void sync.setAutoUpdate(v === 'on')}
          options={[
            { value: 'on', label: t('calendarSync.autoOn') },
            { value: 'off', label: t('calendarSync.autoOff') },
          ]}
        />
        <AppText variant="caption" tone="secondary">
          {t('calendarSync.autoUpdateHint')}
        </AppText>
      </Section>

      {results ? (
        <View style={styles.stack} testID="calendar-results">
          {resultCount(['created', 'adopted', 'updated', 'removed']) > 0 ? (
            <Notice
              tone="success"
              message={[
                resultCount(['created', 'adopted']) > 0
                  ? t('calendarSync.resultCreated', { count: resultCount(['created', 'adopted']) })
                  : null,
                resultCount(['updated']) > 0
                  ? t('calendarSync.resultUpdated', { count: resultCount(['updated']) })
                  : null,
                resultCount(['removed']) > 0
                  ? t('calendarSync.resultRemoved', { count: resultCount(['removed']) })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            />
          ) : null}
          {resultCount(['missingOnDevice']) > 0 ? (
            <Notice
              tone="info"
              message={t('calendarSync.resultMissing', { count: resultCount(['missingOnDevice']) })}
            />
          ) : null}
          {resultCount(['failed']) > 0 ? (
            <Notice
              tone="danger"
              message={t('calendarSync.resultFailed', { count: resultCount(['failed']) })}
            />
          ) : null}
        </View>
      ) : null}

      {conflicts.length > 0 && plan ? (
        <Section title={t('calendarSync.conflictsTitle')}>
          <Notice tone="warning" message={t('calendarSync.conflictsMessage')} />
          <Card padding="lg" style={styles.list} testID="calendar-conflicts">
            {conflicts.map((id, i) => {
              const shift = sync.shifts.data?.find((s) => s.id === id);
              return (
                <ListItem
                  key={id}
                  title={shift ? when(shift.startsAt, shift.endsAt) : id}
                  divider={i < conflicts.length - 1}
                />
              );
            })}
          </Card>
          <Button
            testID="calendar-overwrite"
            label={t('calendarSync.overwrite')}
            variant="secondary"
            loading={sync.apply.isPending}
            onPress={() => {
              const ids = new Set(conflicts);
              run({
                plan: {
                  actions: sync.plan().actions.filter((a) => ids.has(a.shiftId)),
                  unchanged: [],
                },
                overwriteShiftIds: ids,
              });
            }}
          />
        </Section>
      ) : null}

      <Section
        title={t('calendarSync.shifts')}
        accessory={
          upcoming.length > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              testID="calendar-select-all"
              label={t(selected.size > 0 ? 'calendarSync.selectNone' : 'calendarSync.selectAll')}
              onPress={() =>
                setSelected(
                  selected.size > 0
                    ? new Set()
                    : new Set(upcoming.filter((s) => !sync.records[s.id]).map((s) => s.id)),
                )
              }
            />
          ) : undefined
        }
      >
        {sync.shifts.isPending ? (
          <SkeletonCard />
        ) : upcoming.length === 0 ? (
          <Card variant="outlined">
            <AppText tone="secondary">{t('calendarSync.noShifts')}</AppText>
          </Card>
        ) : (
          <Card padding="lg" style={styles.list}>
            {upcoming.map((shift, i) => {
              const exported = Boolean(sync.records[shift.id]);
              const label = when(shift.startsAt, shift.endsAt);
              const marked = exported ? toRemove.has(shift.id) : selected.has(shift.id);
              const where = [
                sync.labels.position(shift.positionId),
                sync.labels.location(shift.locationId),
              ]
                .filter(Boolean)
                .join(' · ');
              return (
                <ListItem
                  key={shift.id}
                  testID={`calendar-shift-${shift.id}`}
                  title={label}
                  subtitle={where || undefined}
                  leading={
                    <Icon
                      name={
                        exported
                          ? marked
                            ? 'remove-circle'
                            : 'checkmark-circle'
                          : marked
                            ? 'checkbox'
                            : 'square-outline'
                      }
                      size={24}
                      color={exported && marked ? colors.danger : colors.accent}
                    />
                  }
                  trailing={
                    exported ? (
                      <Badge
                        label={t(marked ? 'calendarSync.removeSelected' : 'calendarSync.exported')}
                        tone={marked ? 'danger' : 'success'}
                      />
                    ) : marked ? (
                      <Badge label={t('calendarSync.selected')} tone="accent" />
                    ) : undefined
                  }
                  onPress={() =>
                    exported
                      ? setToRemove((s) => toggle(s, shift.id))
                      : setSelected((s) => toggle(s, shift.id))
                  }
                  divider={i < upcoming.length - 1}
                />
              );
            })}
          </Card>
        )}
      </Section>

      <Section title={t('calendarSync.summary')}>
        {!sync.calendarId ? (
          <Notice tone="info" message={t('calendarSync.calendarHint')} />
        ) : !plan || !counts ? (
          <SkeletonCard />
        ) : plan.actions.length === 0 ? (
          <Notice
            tone="success"
            message={t('calendarSync.upToDate')}
            testID="calendar-up-to-date"
          />
        ) : (
          <View style={styles.stack} testID="calendar-summary">
            <Card padding="lg" style={styles.list}>
              {plan.actions.map((a, i) => {
                const shift = sync.shifts.data?.find((s) => s.id === a.shiftId);
                const title = shift
                  ? when(shift.startsAt, shift.endsAt)
                  : a.type === 'remove'
                    ? formatDateTime(new Date(a.record.shiftStartsAt), locale)
                    : a.shiftId;
                const subtitle =
                  a.type === 'create'
                    ? t('calendarSync.summaryCreate', { count: 1 })
                    : a.type === 'update'
                      ? t('calendarSync.summaryUpdate', { count: 1 })
                      : a.reason === 'cancelled'
                        ? t('calendarSync.reasonCancelled')
                        : a.reason === 'notInSchedule'
                          ? t('calendarSync.reasonNotInSchedule')
                          : t('calendarSync.summaryRemove', { count: 1 });
                return (
                  <ListItem
                    key={`${a.type}-${a.shiftId}`}
                    title={title}
                    subtitle={subtitle}
                    leading={
                      <Icon
                        name={
                          a.type === 'create'
                            ? 'add-circle-outline'
                            : a.type === 'update'
                              ? 'sync-outline'
                              : 'trash-outline'
                        }
                        size={22}
                        color={a.type === 'remove' ? colors.danger : colors.accent}
                      />
                    }
                    divider={i < plan.actions.length - 1}
                  />
                );
              })}
            </Card>
            <AppText variant="caption" tone="secondary">
              {[
                t('calendarSync.summaryCreate', { count: counts.create }),
                t('calendarSync.summaryUpdate', { count: counts.update }),
                t('calendarSync.summaryRemove', { count: counts.remove }),
              ].join(' · ')}
            </AppText>
            <Button
              testID="calendar-apply"
              label={t('calendarSync.apply')}
              icon="checkmark-outline"
              loading={sync.apply.isPending}
              onPress={() => run({ plan })}
              fullWidth
            />
          </View>
        )}
      </Section>

      {Object.keys(sync.records).length > 0 ? (
        <Section title={t('calendarSync.forget')}>
          <AppText variant="caption" tone="secondary">
            {t('calendarSync.forgetHint')}
          </AppText>
          <Button
            testID="calendar-forget"
            label={t('calendarSync.forget')}
            variant="danger"
            onPress={() => {
              setResults(null);
              void sync.forget();
            }}
          />
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: spacing.md,
  },
  list: {
    paddingVertical: spacing.xs,
  },
});
