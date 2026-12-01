import {
  addDays,
  addMonths,
  startOfMonth,
  toDateKey,
  zoneOffsetMinutes,
  type DateKey,
} from '@/shared/utils/datetime';

import type { Shift } from './types';
import { safePlannedMinutes, shiftDateKey, shiftSpanMinutes } from './workingHours';

/**
 * Employee-facing views of published shifts: what is next, what is today and planned-hour
 * summaries per week/month. Everything here is PLANNED time from the schedule, never actual
 * time worked, and nothing here is a payroll figure.
 *
 * Attribution rule (same as the rest of the app): a shift belongs to the Vienna calendar day,
 * week and month in which it STARTS. An overnight shift 31 Mar 22:00 – 1 Apr 06:00 counts
 * fully towards March.
 */

type TimedStatusShift = Pick<Shift, 'id' | 'startsAt' | 'endsAt' | 'breaks' | 'status'>;

export const isActiveShift = (shift: Pick<Shift, 'status'>) => shift.status !== 'cancelled';

const byStart = <T extends Pick<Shift, 'startsAt'>>(a: T, b: T) =>
  Date.parse(a.startsAt) - Date.parse(b.startsAt);

/** Shifts whose local start day lies in [from, toExclusive). */
export function shiftsStartingBetween<T extends Pick<Shift, 'startsAt'>>(
  shifts: readonly T[],
  from: DateKey,
  toExclusive: DateKey,
): T[] {
  return shifts.filter((s) => {
    const day = shiftDateKey(s);
    return day >= from && day < toExclusive;
  });
}

export interface PlannedSummary {
  shiftCount: number;
  plannedMinutes: number;
  /** Average planned minutes per shift, rounded to whole minutes; 0 without shifts. */
  averageMinutesPerShift: number;
}

/** Planned totals for a set of shifts. Cancelled shifts are ignored entirely. */
export function summarizePlanned(shifts: readonly TimedStatusShift[]): PlannedSummary {
  const active = shifts.filter(isActiveShift);
  const plannedMinutes = active.reduce((sum, s) => sum + safePlannedMinutes(s), 0);
  return {
    shiftCount: active.length,
    plannedMinutes,
    averageMinutesPerShift: active.length ? Math.round(plannedMinutes / active.length) : 0,
  };
}

export interface PeriodSummary extends PlannedSummary {
  /** First local day of the period (Monday for weeks, the 1st for months). */
  start: DateKey;
}

/** Planned summary per calendar month, newest first, for `count` months ending at `month`. */
export function monthlyHistory(
  shifts: readonly TimedStatusShift[],
  month: DateKey,
  count: number,
): PeriodSummary[] {
  const last = startOfMonth(month);
  return Array.from({ length: count }, (_, i) => {
    const start = addMonths(last, -i);
    const end = addMonths(start, 1);
    return { start, ...summarizePlanned(shiftsStartingBetween(shifts, start, end)) };
  });
}

/** Planned summary per ISO week, newest first, for `count` weeks ending at `weekStart`. */
export function weeklyHistory(
  shifts: readonly TimedStatusShift[],
  weekStart: DateKey,
  count: number,
): PeriodSummary[] {
  return Array.from({ length: count }, (_, i) => {
    const start = addDays(weekStart, -7 * i);
    return { start, ...summarizePlanned(shiftsStartingBetween(shifts, start, addDays(start, 7))) };
  });
}

export interface EmployeeAgenda<T> {
  /** Active shifts that start today or are still running today (e.g. a night shift). */
  today: T[];
  /** The first active shift that has not started yet. */
  next: T | null;
  /** Active shifts after `next`, in order. */
  later: T[];
}

/** Splits the employee's shifts into today / next / later relative to `now`. */
export function buildAgenda<T extends TimedStatusShift>(
  shifts: readonly T[],
  now: Date,
): EmployeeAgenda<T> {
  const nowMs = now.getTime();
  const today = toDateKey(now);
  const active = shifts.filter(isActiveShift).slice().sort(byStart);

  const todayShifts = active.filter(
    (s) =>
      shiftDateKey(s) === today ||
      (Date.parse(s.startsAt) <= nowMs && Date.parse(s.endsAt) > nowMs),
  );
  const future = active.filter((s) => Date.parse(s.startsAt) > nowMs);
  const [next = null, ...later] = future;
  return { today: todayShifts, next, later };
}

export type ShiftPhase = 'upcoming' | 'ongoing' | 'finished';

export function shiftPhase(shift: Pick<Shift, 'startsAt' | 'endsAt'>, now: Date): ShiftPhase {
  const t = now.getTime();
  if (t < Date.parse(shift.startsAt)) return 'upcoming';
  if (t < Date.parse(shift.endsAt)) return 'ongoing';
  return 'finished';
}

export interface ShiftDetails {
  startDay: DateKey;
  endDay: DateKey;
  /** Ends on a later local day than it starts. */
  overnight: boolean;
  /** Real elapsed minutes from start to end. */
  spanMinutes: number;
  unpaidBreakMinutes: number;
  paidBreakMinutes: number;
  /** Elapsed time minus unpaid breaks. */
  plannedMinutes: number;
  /**
   * Change of the Vienna UTC offset during the shift in minutes: +60 when clocks go forward
   * (spring), -60 when they go back (autumn), 0 otherwise.
   */
  clockChangeMinutes: number;
}

function breakMinutes(b: Shift['breaks'][number]): number {
  return Math.max(0, Math.round((Date.parse(b.endsAt) - Date.parse(b.startsAt)) / 60_000));
}

/** Everything the shift detail screen shows, derived from the stored instants. */
export function describeShift(shift: Pick<Shift, 'startsAt' | 'endsAt' | 'breaks'>): ShiftDetails {
  const start = new Date(shift.startsAt);
  const end = new Date(shift.endsAt);
  const startDay = toDateKey(start);
  const endDay = toDateKey(end);
  const unpaid = shift.breaks.filter((b) => !b.isPaid).reduce((s, b) => s + breakMinutes(b), 0);
  const paid = shift.breaks.filter((b) => b.isPaid).reduce((s, b) => s + breakMinutes(b), 0);
  return {
    startDay,
    endDay,
    // A shift ending exactly at midnight is not shown as overnight.
    overnight: endDay > startDay && !(endDay === addDays(startDay, 1) && isMidnight(end)),
    spanMinutes: shiftSpanMinutes(shift),
    unpaidBreakMinutes: unpaid,
    paidBreakMinutes: paid,
    plannedMinutes: safePlannedMinutes(shift),
    clockChangeMinutes: zoneOffsetMinutes(end) - zoneOffsetMinutes(start),
  };
}

function isMidnight(date: Date): boolean {
  return toDateKey(date) !== toDateKey(new Date(date.getTime() - 1));
}
