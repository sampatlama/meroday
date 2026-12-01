import {
  addDays,
  addMonths,
  startOfMonth,
  startOfWeek,
  toDateKey,
  zoneOffsetMinutes,
  type DateKey,
} from '@/shared/utils/datetime';

import type { Shift, ShiftBreak, TimedShift } from './types';

/**
 * Planned working-time calculations.
 *
 * Everything here describes the SCHEDULE (planned time). It is never actual time worked
 * (Meroday has no clock-in/out) and it is not a payroll or legal compliance calculation.
 *
 * Terms used throughout:
 * - elapsed time     real time from shift start to shift end. Computed from UTC instants, so an
 *                    overnight shift across a DST change counts the hours that really pass
 *                    (22:00–06:00 is 7 h in spring and 9 h in autumn in Europe/Vienna).
 * - wall-clock time  what the clock on the wall shows (06:00 − 22:00 = 8 h). Only for display.
 * - paid break       counts as working time.
 * - unpaid break     does not count as working time.
 * - planned paid time   elapsed − unpaid breaks  (the "planned hours" shown to employees)
 * - planned on-task time elapsed − all breaks    (time actually scheduled to work)
 *
 * Every break must say explicitly whether it is paid: a missing flag is an error, never
 * silently treated as unpaid.
 *
 * Period attribution: a shift belongs to the Europe/Vienna calendar day, ISO week and month
 * in which it STARTS (the whole shift, including the part after midnight). This matches the
 * rest of the app (schedules, roster grid, calendar export).
 */

const MS_PER_MINUTE = 60_000;

export class WorkingTimeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkingTimeError';
  }
}

function instant(iso: string, what: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new WorkingTimeError(`Invalid ${what} time "${iso}"`);
  return ms;
}

const toMinutes = (ms: number) => Math.round(ms / MS_PER_MINUTE);

export interface ShiftWorkingTime {
  /** Real elapsed minutes from start to end. */
  elapsedMinutes: number;
  /** Minutes as read on the local clock (differs from elapsed on DST change nights). */
  wallClockMinutes: number;
  /** +60 when clocks go forward during the shift, −60 when they go back, otherwise 0. */
  clockChangeMinutes: number;
  paidBreakMinutes: number;
  unpaidBreakMinutes: number;
  /** Elapsed time minus unpaid breaks. This is what "planned hours" means in Meroday. */
  plannedPaidMinutes: number;
  /** Elapsed time minus all breaks. */
  plannedOnTaskMinutes: number;
  /** Ends on a later local calendar day than it starts (ending exactly at 00:00 does not count). */
  overnight: boolean;
}

function validateBreaks(
  breaks: readonly ShiftBreak[],
  shiftStart: number,
  shiftEnd: number,
): { start: number; end: number; isPaid: boolean }[] {
  const parsed = breaks.map((b) => {
    if (typeof b.isPaid !== 'boolean') {
      throw new WorkingTimeError('Break must state whether it is paid');
    }
    const start = instant(b.startsAt, 'break start');
    const end = instant(b.endsAt, 'break end');
    if (end <= start) throw new WorkingTimeError('Break must end after it starts');
    if (start < shiftStart || end > shiftEnd) {
      throw new WorkingTimeError('Break must lie within the shift');
    }
    return { start, end, isPaid: b.isPaid };
  });
  parsed.sort((a, b) => a.start - b.start);
  for (let i = 1; i < parsed.length; i++) {
    if (parsed[i]!.start < parsed[i - 1]!.end) {
      throw new WorkingTimeError('Breaks must not overlap');
    }
  }
  return parsed;
}

/**
 * Full breakdown of one shift. Throws `WorkingTimeError` for data that cannot produce a
 * meaningful number (end before start, overlapping breaks, breaks outside the shift, missing
 * paid flag, no working time left).
 */
export function shiftWorkingTime(shift: TimedShift): ShiftWorkingTime {
  const start = instant(shift.startsAt, 'shift start');
  const end = instant(shift.endsAt, 'shift end');
  if (end <= start) throw new WorkingTimeError('Shift must end after it starts');

  const breaks = validateBreaks(shift.breaks, start, end);
  const elapsedMinutes = toMinutes(end - start);
  const paidBreakMinutes = breaks
    .filter((b) => b.isPaid)
    .reduce((s, b) => s + toMinutes(b.end - b.start), 0);
  const unpaidBreakMinutes = breaks
    .filter((b) => !b.isPaid)
    .reduce((s, b) => s + toMinutes(b.end - b.start), 0);
  if (unpaidBreakMinutes >= elapsedMinutes) {
    throw new WorkingTimeError('Unpaid breaks must be shorter than the shift');
  }

  const startDate = new Date(start);
  const endDate = new Date(end);
  const clockChangeMinutes = zoneOffsetMinutes(endDate) - zoneOffsetMinutes(startDate);
  const startDay = toDateKey(startDate);
  const lastDay = toDateKey(new Date(end - 1));

  return {
    elapsedMinutes,
    wallClockMinutes: elapsedMinutes + clockChangeMinutes,
    clockChangeMinutes,
    paidBreakMinutes,
    unpaidBreakMinutes,
    plannedPaidMinutes: elapsedMinutes - unpaidBreakMinutes,
    plannedOnTaskMinutes: elapsedMinutes - unpaidBreakMinutes - paidBreakMinutes,
    overnight: lastDay > startDay,
  };
}

/** Like `shiftWorkingTime` but returns null for invalid data (e.g. half-edited drafts). */
export function safeShiftWorkingTime(shift: TimedShift): ShiftWorkingTime | null {
  try {
    return shiftWorkingTime(shift);
  } catch (error) {
    if (error instanceof WorkingTimeError) return null;
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Totals over periods
// ---------------------------------------------------------------------------

type PlannableShift = TimedShift & Partial<Pick<Shift, 'status'>>;

export interface PlannedTotals {
  /** Active (not cancelled) shifts with valid times. */
  shiftCount: number;
  /** Shifts skipped because their data is invalid (shown as a warning, never guessed). */
  invalidShiftCount: number;
  elapsedMinutes: number;
  paidBreakMinutes: number;
  unpaidBreakMinutes: number;
  plannedPaidMinutes: number;
  plannedOnTaskMinutes: number;
  overnightShiftCount: number;
  /** Shifts that span a DST clock change. */
  clockChangeShiftCount: number;
}

export const EMPTY_TOTALS: PlannedTotals = Object.freeze({
  shiftCount: 0,
  invalidShiftCount: 0,
  elapsedMinutes: 0,
  paidBreakMinutes: 0,
  unpaidBreakMinutes: 0,
  plannedPaidMinutes: 0,
  plannedOnTaskMinutes: 0,
  overnightShiftCount: 0,
  clockChangeShiftCount: 0,
});

/** Sums the working time of shifts. Cancelled shifts are ignored entirely. */
export function plannedTotals(shifts: readonly PlannableShift[]): PlannedTotals {
  const totals = { ...EMPTY_TOTALS };
  for (const shift of shifts) {
    if (shift.status === 'cancelled') continue;
    const wt = safeShiftWorkingTime(shift);
    if (!wt) {
      totals.invalidShiftCount += 1;
      continue;
    }
    totals.shiftCount += 1;
    totals.elapsedMinutes += wt.elapsedMinutes;
    totals.paidBreakMinutes += wt.paidBreakMinutes;
    totals.unpaidBreakMinutes += wt.unpaidBreakMinutes;
    totals.plannedPaidMinutes += wt.plannedPaidMinutes;
    totals.plannedOnTaskMinutes += wt.plannedOnTaskMinutes;
    if (wt.overnight) totals.overnightShiftCount += 1;
    if (wt.clockChangeMinutes !== 0) totals.clockChangeShiftCount += 1;
  }
  return totals;
}

/** Average planned paid minutes per valid shift, rounded; 0 without shifts. */
export function averagePlannedPaidMinutes(totals: PlannedTotals): number {
  return totals.shiftCount ? Math.round(totals.plannedPaidMinutes / totals.shiftCount) : 0;
}

/** The Vienna calendar day a shift is attributed to (its start day). */
export function attributionDay(shift: Pick<Shift, 'startsAt'>): DateKey {
  return toDateKey(new Date(instant(shift.startsAt, 'shift start')));
}

function startingIn<T extends Pick<Shift, 'startsAt'>>(
  shifts: readonly T[],
  from: DateKey,
  toExclusive: DateKey,
): T[] {
  return shifts.filter((s) => {
    const ms = Date.parse(s.startsAt);
    if (Number.isNaN(ms)) return false;
    const day = toDateKey(new Date(ms));
    return day >= from && day < toExclusive;
  });
}

export interface PeriodTotals extends PlannedTotals {
  /** First local day of the period. */
  start: DateKey;
  /** First local day after the period. */
  endExclusive: DateKey;
}

const period = (shifts: readonly PlannableShift[], start: DateKey, endExclusive: DateKey) => ({
  start,
  endExclusive,
  ...plannedTotals(startingIn(shifts, start, endExclusive)),
});

/** Totals for one Vienna calendar day. */
export function dailyTotals(shifts: readonly PlannableShift[], day: DateKey): PeriodTotals {
  return period(shifts, day, addDays(day, 1));
}

/** Totals for the ISO week (Monday–Sunday) containing `day`. */
export function weeklyTotals(shifts: readonly PlannableShift[], day: DateKey): PeriodTotals {
  const start = startOfWeek(day);
  return period(shifts, start, addDays(start, 7));
}

/** Totals for the calendar month containing `day`. */
export function monthlyTotals(shifts: readonly PlannableShift[], day: DateKey): PeriodTotals {
  const start = startOfMonth(day);
  return period(shifts, start, addMonths(start, 1));
}

/** Daily totals for each of the given days, in the given order (empty days included). */
export function dailySeries(
  shifts: readonly PlannableShift[],
  days: readonly DateKey[],
): PeriodTotals[] {
  return days.map((day) => dailyTotals(shifts, day));
}

/** Weekly totals for `count` weeks ending with the week containing `day`, newest first. */
export function weeklySeries(
  shifts: readonly PlannableShift[],
  day: DateKey,
  count: number,
): PeriodTotals[] {
  const last = startOfWeek(day);
  return Array.from({ length: count }, (_, i) => weeklyTotals(shifts, addDays(last, -7 * i)));
}

/** Monthly totals for `count` months ending with the month containing `day`, newest first. */
export function monthlySeries(
  shifts: readonly PlannableShift[],
  day: DateKey,
  count: number,
): PeriodTotals[] {
  const last = startOfMonth(day);
  return Array.from({ length: count }, (_, i) => monthlyTotals(shifts, addMonths(last, -i)));
}

/**
 * A month split into its calendar weeks, each clipped to the month (the first and last
 * segment can be shorter than 7 days). Used for "per week" bars in a month view, so a week
 * that straddles two months only shows the shifts of this month.
 */
export function monthWeekSegments(shifts: readonly PlannableShift[], day: DateKey): PeriodTotals[] {
  const monthStart = startOfMonth(day);
  const monthEnd = addMonths(monthStart, 1);
  const segments: PeriodTotals[] = [];
  for (let start = monthStart; start < monthEnd;) {
    const nextWeek = addDays(startOfWeek(start), 7);
    const end = nextWeek < monthEnd ? nextWeek : monthEnd;
    segments.push(period(shifts, start, end));
    start = end;
  }
  return segments;
}
