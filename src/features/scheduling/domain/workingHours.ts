import { toDateKey, type DateKey } from '@/shared/utils/datetime';

import type { Shift, ShiftBreak, TimedShift } from './types';
import { shiftWorkingTime, WorkingTimeError } from './workingTime';

const MS_PER_MINUTE = 60_000;

export class InvalidShiftError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidShiftError';
  }
}

function minutesBetween(startsAt: string, endsAt: string): number {
  const start = Date.parse(startsAt);
  const end = Date.parse(endsAt);
  if (Number.isNaN(start) || Number.isNaN(end)) {
    throw new InvalidShiftError('Invalid start or end time');
  }
  return Math.round((end - start) / MS_PER_MINUTE);
}

/** Elapsed minutes between start and end. Real elapsed time, so DST is handled. */
export function shiftSpanMinutes(shift: Pick<Shift, 'startsAt' | 'endsAt'>): number {
  const span = minutesBetween(shift.startsAt, shift.endsAt);
  if (span <= 0) throw new InvalidShiftError('Shift must end after it starts');
  return span;
}

/** Total minutes of unpaid breaks (paid breaks are working time). */
export function unpaidBreakMinutes(breaks: readonly ShiftBreak[]): number {
  return breaks
    .filter((b) => !b.isPaid)
    .reduce((sum, b) => sum + Math.max(0, minutesBetween(b.startsAt, b.endsAt)), 0);
}

/**
 * Planned working minutes for one shift: elapsed time minus unpaid breaks.
 * Elapsed (not wall-clock) time is used so a night shift across a DST change counts
 * the hours actually worked. Delegates to `shiftWorkingTime` (single source of truth),
 * which also rejects overlapping breaks, breaks outside the shift and missing paid flags.
 */
export function plannedMinutes(shift: TimedShift): number {
  try {
    return shiftWorkingTime(shift).plannedPaidMinutes;
  } catch (error) {
    if (error instanceof WorkingTimeError) throw new InvalidShiftError(error.message);
    throw error;
  }
}

/** Like plannedMinutes but returns 0 instead of throwing (for display of drafts). */
export function safePlannedMinutes(shift: TimedShift): number {
  try {
    return plannedMinutes(shift);
  } catch {
    return 0;
  }
}

const isActive = (shift: { status?: Shift['status'] }) => shift.status !== 'cancelled';

/** Sum of planned minutes, ignoring cancelled shifts. */
export function totalPlannedMinutes(
  shifts: readonly (TimedShift & { status?: Shift['status'] })[],
): number {
  return shifts.filter(isActive).reduce((sum, s) => sum + safePlannedMinutes(s), 0);
}

/** The local calendar day a shift belongs to (the day it starts). */
export function shiftDateKey(shift: Pick<Shift, 'startsAt'>): DateKey {
  return toDateKey(new Date(shift.startsAt));
}

/** Groups shifts by their local start day, each group sorted by start time. */
export function groupShiftsByDay<T extends Pick<Shift, 'startsAt'>>(
  shifts: readonly T[],
): Map<DateKey, T[]> {
  const groups = new Map<DateKey, T[]>();
  for (const shift of shifts) {
    const key = shiftDateKey(shift);
    const group = groups.get(key);
    if (group) group.push(shift);
    else groups.set(key, [shift]);
  }
  for (const group of groups.values()) {
    group.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  }
  return groups;
}

/** Planned minutes per day for the given days (days without shifts are 0). */
export function plannedMinutesByDay(
  shifts: readonly (TimedShift & Pick<Shift, 'status'>)[],
  days: readonly DateKey[],
): { date: DateKey; minutes: number }[] {
  const groups = groupShiftsByDay(shifts);
  return days.map((date) => ({ date, minutes: totalPlannedMinutes(groups.get(date) ?? []) }));
}
