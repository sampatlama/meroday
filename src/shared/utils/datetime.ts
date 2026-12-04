import { APP_TIMEZONE, type SupportedLocale } from '@/shared/constants/app';

/**
 * Date/time helpers that interpret everything in the business timezone
 * (Europe/Vienna) regardless of the device's timezone.
 *
 * A "date key" is a calendar day in Vienna written as `YYYY-MM-DD`.
 * Instants (points in time) are plain `Date` objects / ISO strings in UTC.
 */

export type DateKey = string;

const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const partsFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = partsFormatterCache.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    partsFormatterCache.set(timeZone, formatter);
  }
  return formatter;
}

/** Wall-clock parts of an instant in the given timezone. */
export function getZonedParts(date: Date, timeZone: string = APP_TIMEZONE): ZonedParts {
  const parts = getPartsFormatter(timeZone).formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((p) => p.type === type);
    if (!part) throw new Error(`Missing ${type} in formatted date`);
    return Number(part.value);
  };
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    // Some engines render midnight as 24 even with h23.
    hour: read('hour') % 24,
    minute: read('minute'),
  };
}

function pad(value: number): string {
  return value.toString().padStart(2, '0');
}

export function parseDateKey(key: DateKey): { year: number; month: number; day: number } {
  const match = DATE_KEY_PATTERN.exec(key);
  if (!match) throw new RangeError(`Invalid date key "${key}"`);
  const [, y, m, d] = match;
  const year = Number(y);
  const month = Number(m);
  const day = Number(d);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new RangeError(`Invalid calendar date "${key}"`);
  }
  return { year, month, day };
}

/** The Vienna calendar day an instant falls on. */
export function toDateKey(date: Date, timeZone: string = APP_TIMEZONE): DateKey {
  const { year, month, day } = getZonedParts(date, timeZone);
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Pure calendar arithmetic; unaffected by DST. */
export function addDays(key: DateKey, days: number): DateKey {
  const { year, month, day } = parseDateKey(key);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** ISO weekday: 1 = Monday … 7 = Sunday. */
export function isoWeekday(key: DateKey): number {
  const { year, month, day } = parseDateKey(key);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/** Monday of the week containing `key` (weeks start on Monday in Austria). */
export function startOfWeek(key: DateKey): DateKey {
  return addDays(key, 1 - isoWeekday(key));
}

export function weekDays(weekStart: DateKey): DateKey[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

/**
 * Converts a wall-clock time on a Vienna calendar day to the UTC instant.
 *
 * DST edge cases follow the common convention:
 * - Non-existent times (spring-forward gap, e.g. 02:30) resolve to the instant
 *   one hour later on the wall clock (03:30).
 * - Ambiguous times (fall-back overlap) resolve to the earlier instant.
 */
export function zonedTimeToUtc(key: DateKey, time: string, timeZone: string = APP_TIMEZONE): Date {
  const { year, month, day } = parseDateKey(key);
  const timeMatch = TIME_PATTERN.exec(time);
  if (!timeMatch) throw new RangeError(`Invalid time "${time}", expected HH:mm`);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const offsetAt = (instant: number): number => {
    const p = getZonedParts(new Date(instant), timeZone);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - instant;
  };

  // Try both offsets around the target and pick the earliest that maps back exactly.
  const candidates = [offsetAt(wallAsUtc - 12 * 3_600_000), offsetAt(wallAsUtc + 12 * 3_600_000)]
    .map((offset) => wallAsUtc - offset)
    .sort((a, b) => a - b);
  for (const instant of candidates) {
    if (instant + offsetAt(instant) === wallAsUtc) return new Date(instant);
  }
  // Gap: no exact match. Use the pre-transition offset, which lands after the gap.
  return new Date(wallAsUtc - offsetAt(wallAsUtc - 12 * 3_600_000));
}

/** Today's date key in Vienna. `now` is injectable for tests. */
export function todayKey(now: Date = new Date()): DateKey {
  return toDateKey(now);
}

const INTL_LOCALE: Record<SupportedLocale, string> = {
  de: 'de-AT',
  en: 'en-GB',
};

function formatter(locale: SupportedLocale, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(INTL_LOCALE[locale], { timeZone: APP_TIMEZONE, ...options });
}

/** Noon avoids any DST ambiguity when formatting a calendar day. */
function dateKeyToNoon(key: DateKey): Date {
  return zonedTimeToUtc(key, '12:00');
}

/** e.g. "08:30" — 24h clock in both languages, as is standard in Austria. */
export function formatTime(
  date: Date,
  locale: SupportedLocale,
  timeZone: string = APP_TIMEZONE,
): string {
  return formatter(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(date);
}

/** e.g. "Mo." / "Mon" */
export function formatWeekdayShort(key: DateKey, locale: SupportedLocale): string {
  return formatter(locale, { weekday: 'short' }).format(dateKeyToNoon(key));
}

/** e.g. "Montag, 30. November" / "Monday 30 November" */
export function formatLongDate(key: DateKey, locale: SupportedLocale): string {
  return formatter(locale, { weekday: 'long', day: 'numeric', month: 'long' }).format(
    dateKeyToNoon(key),
  );
}

/** e.g. "30. Nov." / "30 Nov" */
export function formatDayMonth(key: DateKey, locale: SupportedLocale): string {
  return formatter(locale, { day: 'numeric', month: 'short' }).format(dateKeyToNoon(key));
}

export function dayOfMonth(key: DateKey): number {
  return parseDateKey(key).day;
}

/** First day of the month containing `key`. */
export function startOfMonth(key: DateKey): DateKey {
  const { year, month } = parseDateKey(key);
  return `${year}-${pad(month)}-01`;
}

/** Adds whole months to the first day of `key`'s month (calendar arithmetic). */
export function addMonths(key: DateKey, months: number): DateKey {
  const { year, month } = parseDateKey(key);
  const date = new Date(Date.UTC(year, month - 1 + months, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-01`;
}

/** Number of days in the month containing `key`. */
export function daysInMonth(key: DateKey): number {
  const { year, month } = parseDateKey(key);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** All calendar days of the month containing `key`. */
export function monthDays(key: DateKey): DateKey[] {
  const first = startOfMonth(key);
  return Array.from({ length: daysInMonth(first) }, (_, i) => addDays(first, i));
}

/**
 * Days shown in a Monday-first month grid: whole weeks from the Monday on or before the
 * 1st to the Sunday on or after the last day (28–42 days).
 */
export function monthGridDays(key: DateKey): DateKey[] {
  const first = startOfMonth(key);
  const last = addDays(first, daysInMonth(first) - 1);
  const gridStart = startOfWeek(first);
  const gridEnd = addDays(startOfWeek(last), 6);
  const days: DateKey[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) days.push(d);
  return days;
}

/** e.g. "Dezember 2026" / "December 2026" */
export function formatMonthYear(key: DateKey, locale: SupportedLocale): string {
  return formatter(locale, { month: 'long', year: 'numeric' }).format(dateKeyToNoon(key));
}

/** e.g. "01.12.2026" / "01/12/2026" */
export function formatShortDate(key: DateKey, locale: SupportedLocale): string {
  return formatter(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(
    dateKeyToNoon(key),
  );
}

/** e.g. "1. Dez., 08:30" for an instant, in Vienna time (or `timeZone`). */
export function formatDateTime(
  date: Date,
  locale: SupportedLocale,
  timeZone: string = APP_TIMEZONE,
): string {
  return formatter(locale, {
    timeZone,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

/** UTC offset of Vienna (or `timeZone`) at an instant, in minutes (e.g. 60 or 120). */
export function zoneOffsetMinutes(date: Date, timeZone: string = APP_TIMEZONE): number {
  const p = getZonedParts(date, timeZone);
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((wall - Math.floor(date.getTime() / 60_000) * 60_000) / 60_000);
}

/** The earliest of several date keys (keys sort lexically). */
export function minDateKey(first: DateKey, ...rest: DateKey[]): DateKey {
  return rest.reduce((min, k) => (k < min ? k : min), first);
}

/** The latest of several date keys. */
export function maxDateKey(first: DateKey, ...rest: DateKey[]): DateKey {
  return rest.reduce((max, k) => (k > max ? k : max), first);
}
