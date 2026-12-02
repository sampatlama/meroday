import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import { fetchLocations } from '@/features/businesses/api/businessApi';
import {
  AppText,
  Badge,
  Button,
  Card,
  ChipSelect,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  Notice,
  Screen,
  ScreenHeader,
  Section,
  SkeletonCard,
} from '@/shared/components';
import { useTranslation } from '@/shared/i18n';
import { errorKey } from '@/shared/lib/errors';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { colors, spacing } from '@/shared/theme';
import { formatTime, formatWeekdayShort } from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';

import { createSchedule, fetchSchedule, publishSchedule } from '../api/scheduleApi';
import { issueText } from '../components/issueText';
import { RosterGrid } from '../components/RosterGrid';
import { ShiftEditorSheet, type EditorTarget } from '../components/ShiftEditorSheet';
import { WeekNavigator } from '../components/WeekNavigator';
import { localDay } from '../domain/shiftTimes';
import type { Shift } from '../domain/types';
import { summarizeIssues, type IssueSeverity } from '../domain/validation';
import { useRosterWeek } from '../hooks/useRosterWeek';
import { useWeekSelection } from '../hooks/useWeekSelection';

/** Manager/owner weekly roster for one location. */
export function ManagerScheduleScreen() {
  const { t, locale } = useTranslation();
  const queryClient = useQueryClient();
  const membership = useActiveMembership();
  const businessId = membership?.businessId ?? '';
  const { weekStart, goToPreviousWeek, goToNextWeek } = useWeekSelection();

  const locations = useQuery({
    queryKey: queryKeys.locations([businessId]),
    queryFn: () => fetchLocations(requireSupabase(), [businessId]),
    enabled: Boolean(businessId),
  });
  // Managers restricted to one location only see that one.
  const scoped = useMemo(
    () =>
      (locations.data ?? []).filter(
        (l) =>
          !(membership?.role === 'manager' && membership.locationId) ||
          l.id === membership.locationId,
      ),
    [locations.data, membership],
  );
  const [pickedLocation, setPickedLocation] = useState<string | null>(null);
  const locationId =
    scoped.find((l) => l.id === pickedLocation)?.id ??
    membership?.locationId ??
    scoped[0]?.id ??
    null;

  const week = useRosterWeek({ businessId, locationId, weekStart });
  const [target, setTarget] = useState<EditorTarget | null>(null);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [justPublished, setJustPublished] = useState(false);

  const publish = useMutation({
    mutationFn: () => publishSchedule(requireSupabase(), week.schedule!.id),
    onSuccess: async () => {
      setConfirmPublish(false);
      setJustPublished(true);
      await queryClient.invalidateQueries({ queryKey: queryKeys.allSchedules });
    },
    // The server may have published even though the call failed: show the real state.
    onError: () => queryClient.invalidateQueries({ queryKey: queryKeys.allSchedules }),
  });

  const ensureScheduleId = async (): Promise<string> => {
    if (week.schedule) return week.schedule.id;
    const client = requireSupabase();
    const schedule = await createSchedule(client, businessId, locationId!, weekStart).catch(
      // Created meanwhile (e.g. by another manager): use the existing one.
      async () => {
        const existing = await fetchSchedule(client, locationId!, weekStart);
        if (!existing) throw new Error('schedule unavailable');
        return existing;
      },
    );
    queryClient.setQueryData(queryKeys.schedule(locationId!, weekStart), schedule);
    return schedule.id;
  };

  const positionColor = useMemo(() => {
    const map = new Map(week.catalog.positions.map((p) => [p.id, p.color]));
    return (id: string | null) => (id ? (map.get(id) ?? null) : null);
  }, [week.catalog.positions]);

  const severityByShift = useMemo(() => {
    const map = new Map<string, IssueSeverity>();
    for (const issue of week.data?.issues ?? []) {
      if (map.get(issue.shiftId) !== 'error') map.set(issue.shiftId, issue.severity);
    }
    return map;
  }, [week.data?.issues]);

  if (!membership || locations.isPending) return <LoadingState fill />;
  if (locations.isError) {
    return (
      <Screen>
        <ErrorState message={t(errorKey(locations.error))} onRetry={() => locations.refetch()} />
      </Screen>
    );
  }

  const isOwner = membership.role === 'owner';
  const header = (
    <ScreenHeader
      title={t('managerSchedule.title')}
      actions={
        <View style={styles.headerActions}>
          <IconButton
            icon="document-attach-outline"
            accessibilityLabel={t('pdfImport.title')}
            onPress={() => router.push('/pdf-import')}
            testID="open-pdf-import"
          />
          <IconButton
            icon="pricetags-outline"
            accessibilityLabel={t('schedule.catalog')}
            onPress={() => router.push('/catalog')}
            testID="open-catalog"
          />
        </View>
      }
    />
  );

  if (scoped.length === 0) {
    return (
      <Screen testID="screen-manager-schedule">
        {header}
        <EmptyState
          icon="location-outline"
          title={t('schedule.noLocationsTitle')}
          message={t('schedule.noLocationsMessage')}
          action={
            isOwner
              ? { label: t('locations.add'), onPress: () => router.push('/locations') }
              : undefined
          }
        />
      </Screen>
    );
  }

  const schedule = week.schedule;
  const status = schedule?.status ?? null;
  const readOnly = status === 'archived';
  const summary = summarizeIssues(week.data?.issues ?? []);
  const totals = week.data?.roster.totals;

  const memberName = (id: string | null) =>
    id === null
      ? t('schedule.openShifts')
      : (week.members.find((m) => m.membershipId === id)?.name ?? '—');
  const shiftById = new Map((week.data?.weekShifts ?? []).map((s) => [s.id, s] as const));
  const sortedIssues = [...(week.data?.issues ?? [])].sort(
    (a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'),
  );

  const publishedHint = () => {
    if (!schedule?.publishedAt) return '';
    const at = new Date(schedule.publishedAt);
    const date = new Intl.DateTimeFormat(locale === 'de' ? 'de-AT' : 'en-GB', {
      dateStyle: 'medium',
      timeZone: membership.timezone,
    }).format(at);
    return t('schedule.publishedHint', {
      date: `${date}, ${formatTime(at, locale)}`,
      name: schedule.publishedByName ?? '—',
    });
  };

  const openShift = (shift: Shift) => setTarget({ kind: 'edit', shift });

  return (
    <Screen testID="screen-manager-schedule">
      {header}

      {scoped.length > 1 ? (
        <ChipSelect
          testID="location-select"
          layout="scroll"
          accessibilityLabel={t('schedule.location')}
          value={locationId}
          onChange={(id) => {
            setPickedLocation(id);
            setConfirmPublish(false);
            setJustPublished(false);
          }}
          options={scoped.map((l) => ({ value: l.id, label: l.name }))}
        />
      ) : null}

      <WeekNavigator
        weekStart={weekStart}
        onPrevious={() => {
          goToPreviousWeek();
          setConfirmPublish(false);
          setJustPublished(false);
        }}
        onNext={() => {
          goToNextWeek();
          setConfirmPublish(false);
          setJustPublished(false);
        }}
      />

      {week.error ? (
        <ErrorState message={t(errorKey(week.error))} onRetry={week.refetch} />
      ) : week.isPending || !week.data ? (
        <>
          <SkeletonCard />
          <SkeletonCard />
        </>
      ) : (
        <>
          <Card testID="schedule-status">
            <View style={styles.statusRow}>
              <Badge
                label={
                  status === 'published'
                    ? t('schedule.statusPublished')
                    : status === 'archived'
                      ? t('schedule.statusArchived')
                      : t('schedule.statusDraft')
                }
                tone={
                  status === 'published' ? 'success' : status === 'archived' ? 'neutral' : 'warning'
                }
              />
              <AppText variant="caption" tone="secondary" style={styles.flex}>
                {[
                  t('schedule.shiftsCount', { count: totals?.shifts ?? 0 }),
                  t('schedule.plannedTotal', {
                    hours: t('common.hours', {
                      value: formatMinutesAsHours(totals?.plannedMinutes ?? 0),
                    }),
                  }),
                  t('schedule.openCount', { count: totals?.unassigned ?? 0 }),
                ].join(' · ')}
              </AppText>
            </View>
            <AppText variant="caption" tone="muted" style={styles.hint}>
              {!schedule
                ? t('schedule.noSchedule')
                : status === 'published'
                  ? publishedHint()
                  : status === 'archived'
                    ? t('schedule.archivedHint')
                    : t('schedule.draftHint')}
            </AppText>

            {justPublished && status === 'published' ? (
              <Notice
                tone="success"
                message={t('schedule.publishedNotice')}
                testID="published-notice"
              />
            ) : null}

            {status === 'draft' ? (
              <View style={styles.publish}>
                {publish.isError ? (
                  <Notice tone="danger" message={t(errorKey(publish.error))} />
                ) : null}
                {summary.errors > 0 ? (
                  <Notice
                    tone="danger"
                    message={t('schedule.publishBlocked', { count: summary.errors })}
                    testID="publish-blocked"
                  />
                ) : null}
                {confirmPublish && summary.warnings > 0 ? (
                  <Notice
                    tone="warning"
                    message={t('schedule.publishWarningsHint', { count: summary.warnings })}
                  />
                ) : null}
                <Button
                  testID="publish-schedule"
                  label={
                    confirmPublish && summary.warnings > 0
                      ? t('schedule.publishAnyway', { count: summary.warnings })
                      : t('schedule.publish')
                  }
                  icon="paper-plane-outline"
                  fullWidth
                  disabled={summary.errors > 0 || (totals?.shifts ?? 0) === 0}
                  loading={publish.isPending}
                  onPress={() => {
                    if (summary.warnings > 0 && !confirmPublish) setConfirmPublish(true);
                    else publish.mutate();
                  }}
                />
              </View>
            ) : null}
          </Card>

          <Section
            title={t('schedule.checks')}
            accessory={
              <View style={styles.counts}>
                {summary.errors > 0 ? (
                  <Badge
                    label={t('schedule.errorsCount', { count: summary.errors })}
                    tone="danger"
                  />
                ) : null}
                {summary.warnings > 0 ? (
                  <Badge
                    label={t('schedule.warningsCount', { count: summary.warnings })}
                    tone="warning"
                  />
                ) : null}
              </View>
            }
          >
            {sortedIssues.length === 0 ? (
              <AppText tone="muted" testID="no-issues">
                {t('schedule.noIssues')}
              </AppText>
            ) : (
              <Card padding="none" testID="issues-list">
                {sortedIssues.map((issue, index) => {
                  const shift = shiftById.get(issue.shiftId);
                  if (!shift) return null;
                  return (
                    <Pressable
                      key={`${issue.shiftId}-${issue.code}-${index}`}
                      onPress={() => openShift(shift)}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.issue,
                        index > 0 && styles.issueDivider,
                        pressed && styles.pressed,
                      ]}
                    >
                      <View
                        style={[
                          styles.issueDot,
                          {
                            backgroundColor:
                              issue.severity === 'error' ? colors.danger : colors.warning,
                          },
                        ]}
                      />
                      <View style={styles.flex}>
                        <AppText variant="label">
                          {memberName(shift.membershipId)} ·{' '}
                          {formatWeekdayShort(localDay(shift.startsAt), locale)}{' '}
                          {formatTime(new Date(shift.startsAt), locale)}
                        </AppText>
                        <AppText variant="caption" tone="secondary">
                          {issueText(issue, t)}
                        </AppText>
                      </View>
                    </Pressable>
                  );
                })}
              </Card>
            )}
          </Section>

          {week.data.roster.groups.length === 0 && week.data.roster.unassigned.count === 0 ? (
            <Notice
              tone="info"
              message={`${t('schedule.emptyTeamTitle')}. ${t('schedule.emptyTeamMessage')}`}
            />
          ) : null}

          <RosterGrid
            roster={week.data.roster}
            days={week.days}
            severityByShift={severityByShift}
            positionColor={positionColor}
            readOnly={readOnly}
            onPressShift={openShift}
            onAddShift={(member, day) => setTarget({ kind: 'create', member, day })}
          />
        </>
      )}

      <ShiftEditorSheet
        target={target}
        onClose={() => setTarget(null)}
        days={week.days}
        weekStart={weekStart}
        members={week.members}
        positions={week.catalog.positions}
        scheduleStatus={status}
        weekShifts={week.data?.weekShifts ?? []}
        contextShifts={week.data?.context ?? []}
        ensureScheduleId={ensureScheduleId}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
  },
  flex: {
    flex: 1,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  hint: {
    marginTop: spacing.sm,
  },
  publish: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  counts: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  issue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  issueDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  issueDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  pressed: {
    backgroundColor: colors.surfaceMuted,
  },
});
