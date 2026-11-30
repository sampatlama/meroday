import { addDays, toDateKey, type DateKey } from '@/shared/utils/datetime';

import type { Shift, ShiftBreak } from './types';
import { safePlannedMinutes, unpaidBreakMinutes } from './workingHours';

/**
 * Schedule validation. ERRORS make a schedule invalid and block publishing. WARNINGS
 * point at likely problems (Austrian working-time rules, missing assignments) but do
 * not block. The database enforces the error rules again on save and publish.
 */
export const RULES = {
  /** A single shift may not exceed 24 hours. */
  maxShiftMinutes: 24 * 60,
  /** Austria: at least 11 hours of rest between working days (AZG §12). */
  minRestMinutes: 11 * 60,
  /** Austria: more than 6 hours of work require a 30-minute break (AZG §11). */
  breakRequiredAfterMinutes: 6 * 60,
  minBreakMinutes: 30,
  /** Austria: normal maximum of 10 working hours per day (AZG §9). */
  maxDailyMinutes: 10 * 60,
} as const;

export type IssueSeverity = 'error' | 'warning';

export type IssueCode =
  | 'invalidRange'
  | 'tooLong'
  | 'outsideWeek'
  | 'overlap'
  | 'breakOutsideShift'
  | 'breakOverlap'
  | 'breakInvalid'
  | 'noWorkingTime'
  | 'restPeriod'
  | 'missingBreak'
  | 'longDay'
  | 'unassigned';

const SEVERITY: Record<IssueCode, IssueSeverity> = {
  invalidRange: 'error',
  tooLong: 'error',
  outsideWeek: 'error',
  overlap: 'error',
  breakOutsideShift: 'error',
  breakOverlap: 'error',
  breakInvalid: 'error',
  noWorkingTime: 'error',
  restPeriod: 'warning',
  missingBreak: 'warning',
  longDay: 'warning',
  unassigned: 'warning',
};

export interface ScheduleIssue {
  code: IssueCode;
  severity: IssueSeverity;
  shiftId: string;
  /** The other shift involved (overlap, rest period). */
  relatedShiftId?: string;
  membershipId?: string | null;
  /** Values for the message, e.g. rest minutes. */
  params?: Record<string, number | string>;
}

type ValidatableShift = Pick<
  Shift,
  'id' | 'membershipId' | 'startsAt' | 'endsAt' | 'breaks' | 'status'
>;

const ms = (iso: string) => Date.parse(iso);
const minutes = (a: string, b: string) => Math.round((ms(b) - ms(a)) / 60_000);

function issue(
  code: IssueCode,
  shift: ValidatableShift,
  extra: Partial<ScheduleIssue> = {},
): ScheduleIssue {
  return {
    code,
    severity: SEVERITY[code],
    shiftId: shift.id,
    membershipId: shift.membershipId,
    ...extra,
  };
}

/** Checks a single shift on its own (times, breaks, week, assignment, break rules). */
export function validateShiftAlone(shift: ValidatableShift, weekStart?: DateKey): ScheduleIssue[] {
  const issues: ScheduleIssue[] = [];
  const start = ms(shift.startsAt);
  const end = ms(shift.endsAt);

  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    return [issue('invalidRange', shift)];
  }
  const span = minutes(shift.startsAt, shift.endsAt);
  if (span > RULES.maxShiftMinutes) issues.push(issue('tooLong', shift));

  if (weekStart) {
    const day = toDateKey(new Date(shift.startsAt));
    if (day < weekStart || day > addDays(weekStart, 6)) issues.push(issue('outsideWeek', shift));
  }

  const breaks = [...shift.breaks].sort((a, b) => ms(a.startsAt) - ms(b.startsAt));
  let previous: ShiftBreak | undefined;
  for (const b of breaks) {
    if (
      Number.isNaN(ms(b.startsAt)) ||
      Number.isNaN(ms(b.endsAt)) ||
      ms(b.endsAt) <= ms(b.startsAt)
    ) {
      issues.push(issue('breakInvalid', shift));
    } else if (ms(b.startsAt) < start || ms(b.endsAt) > end) {
      issues.push(issue('breakOutsideShift', shift));
    } else if (previous && ms(b.startsAt) < ms(previous.endsAt)) {
      issues.push(issue('breakOverlap', shift));
    }
    previous = b;
  }

  const unpaid = unpaidBreakMinutes(shift.breaks);
  if (unpaid >= span) {
    issues.push(issue('noWorkingTime', shift));
  } else if (span - unpaid > RULES.breakRequiredAfterMinutes && unpaid < RULES.minBreakMinutes) {
    issues.push(issue('missingBreak', shift, { params: { minutes: RULES.minBreakMinutes } }));
  }

  if (shift.membershipId === null) issues.push(issue('unassigned', shift));
  return issues;
}

/**
 * Validates all shifts of a schedule.
 * @param shifts the schedule's shifts
 * @param weekStart the schedule's Monday
 * @param context other shifts of the same employees (e.g. adjacent weeks, other
 *   locations) used only for overlap and rest-period checks
 */
export function validateSchedule(
  shifts: readonly ValidatableShift[],
  weekStart: DateKey,
  context: readonly ValidatableShift[] = [],
): ScheduleIssue[] {
  const active = shifts.filter((s) => s.status !== 'cancelled');
  const ownIds = new Set(active.map((s) => s.id));
  const issues: ScheduleIssue[] = active.flatMap((s) => validateShiftAlone(s, weekStart));
  const valid = (s: ValidatableShift) => ms(s.endsAt) > ms(s.startsAt);

  // Per employee: overlaps and rest periods, including context shifts.
  const byMember = new Map<string, ValidatableShift[]>();
  const all = [...active, ...context.filter((c) => c.status !== 'cancelled' && !ownIds.has(c.id))];
  for (const s of all) {
    if (!s.membershipId || !valid(s)) continue;
    const list = byMember.get(s.membershipId) ?? [];
    list.push(s);
    byMember.set(s.membershipId, list);
  }

  for (const list of byMember.values()) {
    list.sort((a, b) => ms(a.startsAt) - ms(b.startsAt));
    for (let i = 0; i < list.length; i++) {
      const current = list[i]!;
      for (let j = i + 1; j < list.length; j++) {
        const next = list[j]!;
        const gap = minutes(current.endsAt, next.startsAt);
        if (gap < 0) {
          if (ownIds.has(current.id))
            issues.push(issue('overlap', current, { relatedShiftId: next.id }));
          if (ownIds.has(next.id))
            issues.push(issue('overlap', next, { relatedShiftId: current.id }));
          continue;
        }
        // Daily rest is measured between working days: split shifts on the same day
        // (e.g. 08–12 and 17–22) are allowed and covered by the daily maximum instead.
        const sameDay =
          toDateKey(new Date(current.startsAt)) === toDateKey(new Date(next.startsAt));
        if (gap < RULES.minRestMinutes && j === i + 1 && !sameDay) {
          const target = ownIds.has(next.id) ? next : ownIds.has(current.id) ? current : null;
          if (target) {
            issues.push(
              issue('restPeriod', target, {
                relatedShiftId: target === next ? current.id : next.id,
                params: { restMinutes: gap, requiredMinutes: RULES.minRestMinutes },
              }),
            );
          }
        }
        break;
      }
    }

    // Daily maximum per local day (counted on the day each shift starts).
    const perDay = new Map<DateKey, ValidatableShift[]>();
    for (const s of list) {
      const day = toDateKey(new Date(s.startsAt));
      perDay.set(day, [...(perDay.get(day) ?? []), s]);
    }
    for (const dayShifts of perDay.values()) {
      const total = dayShifts.reduce((sum, s) => sum + safePlannedMinutes(s), 0);
      const first = dayShifts.find((s) => ownIds.has(s.id));
      if (total > RULES.maxDailyMinutes && first) {
        issues.push(
          issue('longDay', first, {
            params: { minutes: total, maxMinutes: RULES.maxDailyMinutes },
          }),
        );
      }
    }
  }

  return issues;
}

export function hasErrors(issues: readonly ScheduleIssue[]): boolean {
  return issues.some((i) => i.severity === 'error');
}

export function issuesForShift(issues: readonly ScheduleIssue[], shiftId: string): ScheduleIssue[] {
  return issues.filter((i) => i.shiftId === shiftId);
}

export function summarizeIssues(issues: readonly ScheduleIssue[]): {
  errors: number;
  warnings: number;
} {
  return {
    errors: issues.filter((i) => i.severity === 'error').length,
    warnings: issues.filter((i) => i.severity === 'warning').length,
  };
}
