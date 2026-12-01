import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import {
  type Shift,
  unpaidBreakMinutes,
  totalPlannedMinutes,
  useShiftLabels,
  useShiftsBetween,
} from '@/features/scheduling';
import { useTranslation } from '@/shared/i18n';
import { addDays, todayKey, zonedTimeToUtc } from '@/shared/utils/datetime';
import { formatMinutesAsHours } from '@/shared/utils/duration';

import {
  expoCalendarPort,
  getCalendarAccess,
  listWritableCalendars,
  requestCalendarAccess,
} from '../api/deviceCalendar';
import { buildEventContent, fingerprint } from '../domain/eventContent';
import {
  executeSync,
  planSync,
  pruneRecords,
  type SyncAction,
  type SyncPlan,
} from '../domain/sync';
import { useCalendarSyncStore } from '../store/calendarSyncStore';

/** Shifts from a week ago to 12 weeks ahead can be exported and kept up to date. */
export const SYNC_PAST_DAYS = 7;
export const SYNC_FUTURE_DAYS = 84;

const accessKey = ['calendarAccess'] as const;
const calendarsKey = ['deviceCalendars'] as const;

// Only one sync may write to the device calendar at a time (manual and automatic).
let syncInFlight: Promise<unknown> | null = null;

export function useCalendarSync() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const membership = useActiveMembership();
  const scope = membership?.id ?? null;
  const store = useCalendarSyncStore();
  const hydrated = store.scope !== null && store.scope === scope;

  useEffect(() => {
    if (scope) void useCalendarSyncStore.getState().hydrate(scope);
  }, [scope]);

  const access = useQuery({ queryKey: accessKey, queryFn: getCalendarAccess, staleTime: 0 });
  const granted = access.data?.status === 'granted';

  const requestAccess = useMutation({
    mutationFn: requestCalendarAccess,
    onSuccess: (result) => queryClient.setQueryData(accessKey, result),
  });

  const calendars = useQuery({
    queryKey: calendarsKey,
    queryFn: listWritableCalendars,
    enabled: granted,
  });

  const today = todayKey();
  const fromDay = addDays(today, -SYNC_PAST_DAYS);
  const toDay = addDays(today, SYNC_FUTURE_DAYS);
  const window = useMemo(
    () => ({
      fromIso: zonedTimeToUtc(fromDay, '00:00').toISOString(),
      toIso: zonedTimeToUtc(toDay, '00:00').toISOString(),
    }),
    [fromDay, toDay],
  );
  const shifts = useShiftsBetween(fromDay, toDay, { ownOnly: true });
  const labels = useShiftLabels();

  const buildContent = useCallback(
    (shift: Shift) => {
      const unpaid = unpaidBreakMinutes(shift.breaks);
      return buildEventContent(
        {
          startsAt: shift.startsAt,
          endsAt: shift.endsAt,
          notes: shift.notes,
          positionName: labels.position(shift.positionId),
          workplaceName: labels.location(shift.locationId),
          breakText:
            unpaid > 0 ? t('calendarSync.event.breakValue', { minutes: unpaid }) : undefined,
          plannedText: t('common.hours', {
            value: formatMinutesAsHours(totalPlannedMinutes([shift])),
          }),
        },
        {
          shift: t('calendarSync.event.shift'),
          workplace: t('calendarSync.event.workplace'),
          position: t('calendarSync.event.position'),
          break: t('calendarSync.event.break'),
          planned: t('calendarSync.event.planned'),
          exportedBy: t('calendarSync.event.exportedBy'),
        },
      );
    },
    [labels, t],
  );

  const ready =
    hydrated && granted && Boolean(store.calendarId) && Boolean(shifts.data) && labels.ready;

  const plan = useCallback(
    (options?: { exportShiftIds?: ReadonlySet<string>; removeShiftIds?: ReadonlySet<string> }) =>
      planSync({
        shifts: shifts.data ?? [],
        records: store.records,
        window,
        buildContent,
        ...options,
      }),
    [shifts.data, store.records, window, buildContent],
  );

  const apply = useMutation({
    mutationFn: async (input: { plan: SyncPlan; overwriteShiftIds?: ReadonlySet<string> }) => {
      if (!store.calendarId) throw new Error('No calendar selected');
      const calendarId = store.calendarId;
      const run = (async () => {
        const records = useCalendarSyncStore.getState().records;
        const result = await executeSync(input.plan, records, expoCalendarPort, {
          calendarId,
          overwriteShiftIds: input.overwriteShiftIds,
        });
        const cutoff = zonedTimeToUtc(addDays(fromDay, -30), '00:00').toISOString();
        const state = useCalendarSyncStore.getState();
        await state.setRecords(pruneRecords(result.records, cutoff));
        // Remember conflicts until they are resolved; drop ids that were handled this run.
        const handled = new Set(result.results.map((r) => r.shiftId));
        state.setConflicts([
          ...state.conflictShiftIds.filter((id) => !handled.has(id)),
          ...result.results.filter((r) => r.outcome === 'conflict').map((r) => r.shiftId),
        ]);
        return result.results;
      })();
      while (syncInFlight) await syncInFlight.catch(() => undefined);
      syncInFlight = run;
      try {
        return await run;
      } finally {
        syncInFlight = null;
      }
    },
  });

  return {
    access,
    requestAccess,
    calendars,
    calendarId: store.calendarId,
    setCalendar: store.setCalendar,
    autoUpdate: store.autoUpdate,
    setAutoUpdate: store.setAutoUpdate,
    forget: store.forget,
    records: store.records,
    conflictShiftIds: store.conflictShiftIds,
    shifts,
    labels,
    window,
    ready,
    plan,
    apply,
  };
}

const actionKey = (a: SyncAction) =>
  a.type === 'remove' ? `${a.shiftId}:remove` : `${a.shiftId}:${a.type}:${fingerprint(a.content)}`;

/**
 * Keeps already exported events in step with the published schedule while the employee
 * area is open: changed shifts are updated and cancelled/removed shifts are deleted.
 * Runs only when the user enabled it, never creates events, and never touches an event
 * the user edited in their calendar app (those are reported on the calendar screen).
 */
export function useCalendarAutoSync() {
  const sync = useCalendarSync();
  const attempted = useRef(new Set<string>());
  const { ready, autoUpdate, records, plan, apply } = sync;
  const hasRecords = Object.keys(records).length > 0;

  useEffect(() => {
    if (!ready || !autoUpdate || !hasRecords || apply.isPending) return;
    const pending = plan().actions.filter((a) => !attempted.current.has(actionKey(a)));
    if (pending.length === 0) return;
    pending.forEach((a) => attempted.current.add(actionKey(a)));
    apply.mutate({ plan: { actions: pending, unchanged: [] } });
  }, [ready, autoUpdate, hasRecords, plan, apply]);
}
