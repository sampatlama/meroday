/**
 * Date recognition for German and English rosters. All results are calendar dates
 * (YYYY-MM-DD) without time zone; they are interpreted in the location's time zone later.
 */

export interface ParsedDate {
  date: string;
  /** 1 = fully explicit; lower when the year or the date itself was inferred. */
  certainty: number;
  yearInferred: boolean;
  /** ISO weekday mentioned next to the date (1 = Monday), for consistency checks. */
  statedWeekday: number | null;
}

const MONTHS: Record<string, number> = {
  jan: 1,
  januar: 1,
  jänner: 1,
  jaenner: 1,
  january: 1,
  feb: 2,
  februar: 2,
  feber: 2,
  february: 2,
  mär: 3,
  maer: 3,
  mar: 3,
  märz: 3,
  maerz: 3,
  march: 3,
  apr: 4,
  april: 4,
  mai: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oct: 10,
  oktober: 10,
  october: 10,
  nov: 11,
  november: 11,
  dez: 12,
  dec: 12,
  dezember: 12,
  december: 12,
};

const WEEKDAYS: Record<string, number> = {
  mo: 1,
  mon: 1,
  montag: 1,
  monday: 1,
  di: 2,
  die: 2,
  tue: 2,
  tues: 2,
  dienstag: 2,
  tuesday: 2,
  mi: 3,
  mit: 3,
  wed: 3,
  mittwoch: 3,
  wednesday: 3,
  do: 4,
  don: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  donnerstag: 4,
  thursday: 4,
  fr: 5,
  fre: 5,
  fri: 5,
  freitag: 5,
  friday: 5,
  sa: 6,
  sam: 6,
  sat: 6,
  samstag: 6,
  saturday: 6,
  so: 7,
  son: 7,
  sun: 7,
  sonntag: 7,
  sunday: 7,
};

const pad = (n: number) => String(n).padStart(2, '0');

export function toDateKey(year: number, month: number, day: number): string | null {
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day)
    return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function isoWeekday(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

export function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function mondayOf(dateKey: string): string {
  return addDays(dateKey, 1 - isoWeekday(dateKey));
}

/** Monday of ISO week `week` in `year`. */
export function isoWeekStart(year: number, week: number): string | null {
  if (week < 1 || week > 53) return null;
  const jan4 = toDateKey(year, 1, 4)!;
  return addDays(mondayOf(jan4), (week - 1) * 7);
}

/** Weekday mentioned in a token ("Mo", "Montag", "Mon."), or null. */
export function weekdayFromText(text: string): number | null {
  const token = text.trim().toLowerCase().replace(/[.,:]/g, '');
  return WEEKDAYS[token] ?? null;
}

function weekdayIn(text: string): number | null {
  for (const word of text.toLowerCase().split(/[^a-zäöü]+/)) {
    const wd = WEEKDAYS[word];
    if (wd) return wd;
  }
  return null;
}

/** Picks the year that puts month/day closest to the reference date (for "01.12."). */
function inferYear(
  month: number,
  day: number,
  reference: string,
  preferredYear?: number | null,
): number {
  if (preferredYear) return preferredYear;
  const refYear = Number(reference.slice(0, 4));
  let best = refYear;
  let bestDistance = Infinity;
  for (const y of [refYear - 1, refYear, refYear + 1]) {
    const key = toDateKey(y, month, day);
    if (!key) continue;
    const distance = Math.abs(Date.parse(key) - Date.parse(reference));
    if (distance < bestDistance) {
      best = y;
      bestDistance = distance;
    }
  }
  return best;
}

const twoDigitYear = (y: number) => (y < 100 ? 2000 + y : y);

/**
 * Finds the first date in `text`. Supported: 01.12.2026, 1.12.26, 01.12., 2026-12-01,
 * 01/12/2026 (day first), "1. Dezember 2026", "1 Dec 2026", "Dec 1, 2026".
 */
export function parseDate(
  text: string,
  options: { reference: string; year?: number | null },
): ParsedDate | null {
  const statedWeekday = weekdayIn(text);
  // A year taken from elsewhere in the document is likelier right than one guessed
  // from today's date, but it is still not written on this row.
  const result = (y: number, m: number, d: number, inferred: boolean): ParsedDate | null => {
    const date = toDateKey(y, m, d);
    if (!date) return null;
    const certainty = !inferred ? 1 : options.year ? 0.95 : 0.9;
    return { date, certainty, yearInferred: inferred, statedWeekday };
  };

  let m = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(text);
  if (m) return result(Number(m[1]), Number(m[2]), Number(m[3]), false);

  m = /\b(\d{1,2})[./](\d{1,2})[./](\d{2,4})\b/.exec(text);
  if (m) return result(twoDigitYear(Number(m[3])), Number(m[2]), Number(m[1]), false);

  m = /(?:^|[^\d])(\d{1,2})\.(\d{1,2})\.(?!\d)/.exec(text);
  if (m) {
    const month = Number(m[2]);
    const day = Number(m[1]);
    return result(inferYear(month, day, options.reference, options.year), month, day, true);
  }

  m = /\b(\d{1,2})\.?\s+([A-Za-zäÄöÖüÜ]{3,})\.?(?:\s+(\d{4}))?/.exec(text);
  if (m && MONTHS[m[2]!.toLowerCase()]) {
    const month = MONTHS[m[2]!.toLowerCase()]!;
    const day = Number(m[1]);
    const year = m[3] ? Number(m[3]) : inferYear(month, day, options.reference, options.year);
    return result(year, month, day, !m[3]);
  }

  m = /\b([A-Za-z]{3,})\.?\s+(\d{1,2}),?\s+(\d{4})\b/.exec(text);
  if (m && MONTHS[m[1]!.toLowerCase()]) {
    return result(Number(m[3]), MONTHS[m[1]!.toLowerCase()]!, Number(m[2]), false);
  }
  return null;
}

/**
 * Reads the week a roster covers from title text: "KW 49 2026", "Woche 49/2026",
 * "30.11.2026 – 06.12.2026" or "Woche vom 30.11.2026". Returns the Monday.
 */
export function detectWeekStart(text: string, reference: string): string | null {
  // A week number is never followed by "." or another digit ("Woche 30.11.2026" is a date).
  const kw = /\b(?:KW|Kalenderwoche|Woche|Week|CW)\s*(\d{1,2})(?![.\d])\s*[/,]?\s*(\d{4})?/i.exec(
    text,
  );
  if (kw) {
    const year = kw[2] ? Number(kw[2]) : Number(reference.slice(0, 4));
    const start = isoWeekStart(year, Number(kw[1]));
    if (start) return start;
  }
  const date = parseDate(text, { reference });
  return date ? mondayOf(date.date) : null;
}
