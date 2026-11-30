import {
  addDays,
  formatTime,
  toDateKey,
  zonedTimeToUtc,
  type DateKey,
} from '@/shared/utils/datetime';

/**
 * Converts what a manager types ("08:00" on Tuesday) into UTC instants, and back.
 * All local times are interpreted in the business timezone (Europe/Vienna).
 */

const TIME_PATTERN = /^([01]?\d|2[0-3])[:.]?([0-5]\d)$/;

/** Parses "8:00", "08:00", "08.00" or "0800" into minutes after midnight; null if invalid. */
export function parseTimeOfDay(text: string): number | null {
  const match = TIME_PATTERN.exec(text.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatTimeOfDay(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function localInstant(day: DateKey, minutes: number): string {
  return zonedTimeToUtc(day, formatTimeOfDay(minutes)).toISOString();
}

export type ShiftTimeResult =
  | { ok: true; startsAt: string; endsAt: string; overnight: boolean }
  | { ok: false; error: 'invalidStart' | 'invalidEnd' | 'zeroLength' };

/**
 * Builds a shift interval on a local day. An end time at or before the start time
 * means the shift ends on the next day (overnight), e.g. 22:00–06:00.
 */
export function buildShiftTimes(day: DateKey, startText: string, endText: string): ShiftTimeResult {
  const start = parseTimeOfDay(startText);
  if (start === null) return { ok: false, error: 'invalidStart' };
  const end = parseTimeOfDay(endText);
  if (end === null) return { ok: false, error: 'invalidEnd' };
  if (end === start) return { ok: false, error: 'zeroLength' };
  const overnight = end < start;
  return {
    ok: true,
    startsAt: localInstant(day, start),
    endsAt: localInstant(overnight ? addDays(day, 1) : day, end),
    overnight,
  };
}

/**
 * Resolves a break typed as local times relative to its shift: break times earlier
 * than the shift's start belong to the next day (breaks in overnight shifts).
 */
export function buildBreakTimes(
  day: DateKey,
  shiftStartText: string,
  startText: string,
  endText: string,
): { ok: true; startsAt: string; endsAt: string } | { ok: false; error: 'invalidBreak' } {
  const shiftStart = parseTimeOfDay(shiftStartText);
  const start = parseTimeOfDay(startText);
  const end = parseTimeOfDay(endText);
  if (shiftStart === null || start === null || end === null || start === end) {
    return { ok: false, error: 'invalidBreak' };
  }
  const startDay = start < shiftStart ? addDays(day, 1) : day;
  const endDay = end < start ? addDays(startDay, 1) : startDay;
  return { ok: true, startsAt: localInstant(startDay, start), endsAt: localInstant(endDay, end) };
}

/** "08:00" in the business timezone for an instant (for editing existing shifts). */
export function localTimeText(instant: string): string {
  return formatTime(new Date(instant), 'de');
}

export function localDay(instant: string): DateKey {
  return toDateKey(new Date(instant));
}
