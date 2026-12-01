import { deviceFingerprint, fingerprint, sameSlot } from './eventContent';
import type { DeviceCalendarPort, EventContent, ExportRecord } from './types';

/**
 * Calendar sync in two steps so the user always sees what will happen before anything
 * is written:
 *   1. `planSync` (pure) compares the schedule with the local export records.
 *   2. `executeSync` applies the confirmed plan through a DeviceCalendarPort.
 *
 * Safety rules:
 * - Only events whose ids Meroday stored when it created them are ever updated or deleted.
 * - Before updating or deleting, the device event is read back. If the user edited it in
 *   their calendar app, it is reported as a conflict and left alone unless the user
 *   explicitly chose to overwrite that shift.
 * - An event the user deleted is not re-created automatically.
 * - Before creating, an identical event (same calendar, title and times) is adopted
 *   instead of creating a duplicate (e.g. after a reinstall lost the local records).
 */

export type RecordMap = Readonly<Record<string, ExportRecord>>;

export interface SyncShift {
  id: string;
  startsAt: string;
  status: 'scheduled' | 'cancelled';
}

export type RemoveReason = 'cancelled' | 'notInSchedule' | 'userRequest';

export type SyncAction =
  | { type: 'create'; shiftId: string; content: EventContent }
  | { type: 'update'; shiftId: string; record: ExportRecord; content: EventContent }
  | { type: 'remove'; shiftId: string; record: ExportRecord; reason: RemoveReason };

export interface SyncPlan {
  actions: SyncAction[];
  /** Exported shifts whose events are already up to date. */
  unchanged: string[];
}

export interface PlanInput<S extends SyncShift> {
  /** All of the employee's shifts (incl. cancelled) starting within the window. */
  shifts: readonly S[];
  records: RecordMap;
  /** The window the shifts were loaded for: [fromIso, toIso). */
  window: { fromIso: string; toIso: string };
  /** Shifts the user chose to add to the calendar. */
  exportShiftIds?: ReadonlySet<string>;
  /** Exported shifts the user chose to remove from the calendar. */
  removeShiftIds?: ReadonlySet<string>;
  buildContent: (shift: S) => EventContent;
}

const inWindow = (iso: string, window: PlanInput<SyncShift>['window']) => {
  const t = Date.parse(iso);
  return t >= Date.parse(window.fromIso) && t < Date.parse(window.toIso);
};

export function planSync<S extends SyncShift>(input: PlanInput<S>): SyncPlan {
  const { shifts, records, window } = input;
  const exportIds = input.exportShiftIds ?? new Set<string>();
  const removeIds = input.removeShiftIds ?? new Set<string>();
  const actions: SyncAction[] = [];
  const unchanged: string[] = [];
  const seen = new Set<string>();

  for (const shift of shifts) {
    seen.add(shift.id);
    const record = records[shift.id];
    if (record && removeIds.has(shift.id)) {
      actions.push({ type: 'remove', shiftId: shift.id, record, reason: 'userRequest' });
    } else if (shift.status === 'cancelled') {
      if (record) actions.push({ type: 'remove', shiftId: shift.id, record, reason: 'cancelled' });
    } else if (record) {
      const content = input.buildContent(shift);
      if (fingerprint(content) !== record.fingerprint) {
        actions.push({ type: 'update', shiftId: shift.id, record, content });
      } else {
        unchanged.push(shift.id);
      }
    } else if (exportIds.has(shift.id)) {
      actions.push({ type: 'create', shiftId: shift.id, content: input.buildContent(shift) });
    }
  }

  // Exported shifts inside the window that the schedule no longer shows to this employee
  // (reassigned or the schedule withdrawn).
  for (const record of Object.values(records)) {
    if (seen.has(record.shiftId) || !inWindow(record.shiftStartsAt, window)) continue;
    actions.push({ type: 'remove', shiftId: record.shiftId, record, reason: 'notInSchedule' });
  }

  return { actions, unchanged };
}

export function countActions(plan: SyncPlan) {
  const count = (type: SyncAction['type']) => plan.actions.filter((a) => a.type === type).length;
  return { create: count('create'), update: count('update'), remove: count('remove') };
}

export type SyncOutcome =
  | 'created'
  /** An identical event already existed and is now tracked instead of duplicated. */
  | 'adopted'
  | 'updated'
  | 'removed'
  /** The event was edited in the calendar app; left unchanged. */
  | 'conflict'
  /** The event was deleted in the calendar app; not re-created. */
  | 'missingOnDevice'
  | 'failed';

export interface SyncResult {
  shiftId: string;
  action: SyncAction['type'];
  outcome: SyncOutcome;
}

export interface ExecuteOptions {
  /** Calendar for new events. */
  calendarId: string;
  /** Shifts whose edited events the user explicitly allowed to be overwritten/removed. */
  overwriteShiftIds?: ReadonlySet<string>;
  now?: Date;
}

export interface ExecuteResult {
  records: Record<string, ExportRecord>;
  results: SyncResult[];
}

export async function executeSync(
  plan: SyncPlan,
  records: RecordMap,
  port: DeviceCalendarPort,
  options: ExecuteOptions,
): Promise<ExecuteResult> {
  const next: Record<string, ExportRecord> = { ...records };
  const results: SyncResult[] = [];
  const overwrite = options.overwriteShiftIds ?? new Set<string>();
  const exportedAt = (options.now ?? new Date()).toISOString();

  const remember = (
    shiftId: string,
    eventId: string,
    calendarId: string,
    content: EventContent,
    print: string = fingerprint(content),
  ) => {
    next[shiftId] = {
      shiftId,
      eventId,
      calendarId,
      shiftStartsAt: content.startDate,
      fingerprint: print,
      exportedAt,
    };
  };

  for (const action of plan.actions) {
    const result = (outcome: SyncOutcome) =>
      results.push({ shiftId: action.shiftId, action: action.type, outcome });
    try {
      if (action.type === 'create') {
        const from = new Date(action.content.startDate);
        const to = new Date(action.content.endDate);
        const existing = (await port.findEvents(options.calendarId, from, to)).find((e) =>
          sameSlot(e, action.content),
        );
        if (existing) {
          // Track the event as it is, so later edits by the user are still detected.
          remember(
            action.shiftId,
            existing.id,
            options.calendarId,
            action.content,
            deviceFingerprint(existing),
          );
          result('adopted');
        } else {
          const id = await port.createEvent(options.calendarId, action.content);
          remember(action.shiftId, id, options.calendarId, action.content);
          result('created');
        }
        continue;
      }

      const device = await port.getEvent(action.record.eventId);
      if (!device) {
        // Deleted by the user: forget it and do not re-create it behind their back.
        delete next[action.shiftId];
        result(action.type === 'remove' ? 'removed' : 'missingOnDevice');
        continue;
      }
      const editedByUser = deviceFingerprint(device) !== action.record.fingerprint;
      if (editedByUser && !overwrite.has(action.shiftId)) {
        result('conflict');
        continue;
      }

      if (action.type === 'update') {
        await port.updateEvent(action.record.eventId, action.content);
        remember(action.shiftId, action.record.eventId, action.record.calendarId, action.content);
        result('updated');
      } else {
        await port.deleteEvent(action.record.eventId);
        delete next[action.shiftId];
        result('removed');
      }
    } catch {
      result('failed');
    }
  }

  return { records: next, results };
}

/** Drops records of shifts that started before `cutoffIso` (the events stay in the calendar). */
export function pruneRecords(records: RecordMap, cutoffIso: string): Record<string, ExportRecord> {
  const cutoff = Date.parse(cutoffIso);
  return Object.fromEntries(
    Object.entries(records).filter(([, r]) => Date.parse(r.shiftStartsAt) >= cutoff),
  );
}
