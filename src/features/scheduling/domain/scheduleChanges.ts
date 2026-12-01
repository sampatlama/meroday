import { z } from 'zod';

/**
 * Recent schedule changes for an employee, read from their notification inbox.
 * The database writes these notifications (see the `notify_shift_change` and
 * `notify_schedule_published` triggers); this module turns them into typed, language-
 * independent entries so the UI can phrase them in German or English.
 */

export type ScheduleChangeKind =
  | 'published'
  | 'created'
  | 'updated'
  | 'cancelled'
  /** The shift was given to this employee. */
  | 'assigned'
  /** The shift was taken away from this employee. */
  | 'unassigned';

export interface ScheduleChange {
  id: string;
  kind: ScheduleChangeKind;
  createdAt: string;
  read: boolean;
  shiftId: string | null;
  weekStart: string | null;
  startsAt: string | null;
  endsAt: string | null;
  previousStartsAt: string | null;
  previousEndsAt: string | null;
}

export interface NotificationRecord {
  id: string;
  type: string;
  createdAt: string;
  readAt: string | null;
  data: unknown;
}

const times = z
  .object({
    starts_at: z.string().nullish(),
    ends_at: z.string().nullish(),
    membership_id: z.string().nullish(),
  })
  .nullish();

const shiftUpdatedData = z.object({
  shift_id: z.string(),
  change: z.enum(['created', 'updated', 'cancelled', 'reassigned']),
  old: times,
  new: times,
});

const publishedData = z.object({ week_start: z.string() });

/**
 * Maps one notification to a schedule change, or null if it is not schedule-related or
 * its payload is malformed. `membershipId` is the viewer's membership, used to tell
 * "assigned to me" from "taken away from me" for reassignments.
 */
export function toScheduleChange(
  record: NotificationRecord,
  membershipId: string | null,
): ScheduleChange | null {
  const base = {
    id: record.id,
    createdAt: record.createdAt,
    read: record.readAt !== null,
    shiftId: null,
    weekStart: null,
    startsAt: null,
    endsAt: null,
    previousStartsAt: null,
    previousEndsAt: null,
  };

  if (record.type === 'schedule_published') {
    const parsed = publishedData.safeParse(record.data);
    return parsed.success
      ? { ...base, kind: 'published', weekStart: parsed.data.week_start }
      : null;
  }
  // Cancellations/removals have their own type since push notifications (same payload).
  if (record.type !== 'shift_updated' && record.type !== 'shift_cancelled') return null;

  const parsed = shiftUpdatedData.safeParse(record.data);
  if (!parsed.success) return null;
  const { change, old, new: next } = parsed.data;

  let kind: ScheduleChangeKind = change === 'reassigned' ? 'assigned' : change;
  if (change === 'reassigned' && membershipId && next?.membership_id !== membershipId) {
    kind = 'unassigned';
  }

  return {
    ...base,
    kind,
    shiftId: parsed.data.shift_id,
    startsAt: next?.starts_at ?? null,
    endsAt: next?.ends_at ?? null,
    previousStartsAt: change === 'updated' ? (old?.starts_at ?? null) : null,
    previousEndsAt: change === 'updated' ? (old?.ends_at ?? null) : null,
  };
}

/** Schedule changes, newest first, skipping unrelated or malformed notifications. */
export function toScheduleChanges(
  records: readonly NotificationRecord[],
  membershipId: string | null,
): ScheduleChange[] {
  return records
    .map((r) => toScheduleChange(r, membershipId))
    .filter((c): c is ScheduleChange => c !== null)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** True when the times actually moved (an "updated" change may only touch notes/position). */
export function timesChanged(change: ScheduleChange): boolean {
  return (
    change.previousStartsAt !== null &&
    (Date.parse(change.previousStartsAt) !== Date.parse(change.startsAt ?? '') ||
      Date.parse(change.previousEndsAt ?? '') !== Date.parse(change.endsAt ?? ''))
  );
}
