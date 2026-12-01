/** Shift time and break recognition. Times are local wall-clock "HH:MM". */

export interface ParsedShiftTime {
  start: string;
  end: string;
  /** End at or before start: the shift ends the next day. */
  overnight: boolean;
  /** 1 for HH:MM–HH:MM; lower when minutes were missing ("8-16"). */
  certainty: number;
  /** Character range in the source, so a cell can hold several shifts. */
  index: number;
  length: number;
}

export interface ParsedBreak {
  minutes: number;
  start: string | null;
  end: string | null;
}

const pad = (n: number) => String(n).padStart(2, '0');
const TIME = String.raw`(\d{1,2})(?:[:.h](\d{2}))?`;
const DASH = String.raw`\s*(?:-|–|—|bis|to|until)\s*`;
const RANGE = new RegExp(
  String.raw`(?<![\d:./-])${TIME}${DASH}${TIME}(?:\s*(?:uhr|h))?(?![\d:./-])`,
  'gi',
);

function hhmm(h: string, m: string | undefined): string | null {
  const hours = Number(h);
  const minutes = m === undefined ? 0 : Number(m);
  if (hours > 24 || minutes > 59 || (hours === 24 && minutes > 0)) return null;
  return `${pad(hours % 24)}:${pad(minutes)}`;
}

/** All time ranges in a text (split shifts: "08:00-12:00 / 17:00-22:00"). */
export function parseTimeRanges(text: string): ParsedShiftTime[] {
  const results: ParsedShiftTime[] = [];
  // Break notations ("Pause 12:00-12:30") are not shifts.
  const blank = (s: string) => ' '.repeat(s.length);
  const masked = text
    .replace(BREAK_RANGE, blank)
    // Dates are never shift times ("2026-12-02" must not become 12:00–02:00).
    .replace(/\b\d{4}-\d{1,2}-\d{1,2}\b/g, blank)
    .replace(/\b\d{1,2}[./]\d{1,2}[./]\d{2,4}\b/g, blank)
    .replace(/\b\d{1,2}\/\d{1,2}\b/g, blank);
  for (const m of masked.matchAll(RANGE)) {
    const start = hhmm(m[1]!, m[2]);
    const end = hhmm(m[3]!, m[4]);
    // "1-3" or "12-14" without minutes could be a date range or numbering: require
    // either minutes on one side or a plausible working span.
    if (!start || !end || start === end) continue;
    const hasMinutes = m[2] !== undefined || m[4] !== undefined;
    if (!hasMinutes && !/\b\d{1,2}\s*(?:-|–|bis)\s*\d{1,2}\s*(?:uhr|h)?\b/i.test(m[0])) continue;
    results.push({
      start,
      end,
      overnight: end <= start,
      certainty: hasMinutes && m[2] !== undefined && m[4] !== undefined ? 1 : 0.85,
      index: m.index ?? 0,
      length: m[0].length,
    });
  }
  return results;
}

const BREAK_RANGE =
  /\b(?:pause|break|p)\s*:?\s*(\d{1,2})[:.](\d{2})\s*(?:-|–|bis|to)\s*(\d{1,2})[:.](\d{2})/gi;

/**
 * Break information: "Pause 30", "P30", "P 0:30", "30 min Pause", "(30')", "Pause 0,5 h",
 * "Pause 12:00-12:30". Returns null when the text has no break information at all.
 */
export function parseBreak(text: string): ParsedBreak | null {
  const range = new RegExp(BREAK_RANGE.source, 'i').exec(text);
  if (range) {
    const start = `${pad(Number(range[1]))}:${range[2]}`;
    const end = `${pad(Number(range[3]))}:${range[4]}`;
    let minutes =
      Number(range[3]) * 60 + Number(range[4]) - (Number(range[1]) * 60 + Number(range[2]));
    if (minutes <= 0) minutes += 24 * 60;
    return { minutes, start, end };
  }
  const hm = /\b(?:pause|break|p)\s*:?\s*(\d):(\d{2})\b/i.exec(text);
  if (hm) return { minutes: Number(hm[1]) * 60 + Number(hm[2]), start: null, end: null };
  const hours = /\b(?:pause|break|p)\s*:?\s*(\d+(?:[.,]\d+)?)\s*(?:h|std\.?|stunden?)\b/i.exec(
    text,
  );
  if (hours) {
    return {
      minutes: Math.round(Number(hours[1]!.replace(',', '.')) * 60),
      start: null,
      end: null,
    };
  }
  const minutesAfter =
    /\b(?:pause|break|p)\s*:?\s*(\d{1,3})\s*(?:min\.?|minuten|minutes|m|')?(?![\d:.])/i.exec(text);
  if (minutesAfter) return { minutes: Number(minutesAfter[1]), start: null, end: null };
  const minutesBefore = /\b(\d{1,3})\s*(?:min\.?|minuten|minutes)\s*(?:pause|break)\b/i.exec(text);
  if (minutesBefore) return { minutes: Number(minutesBefore[1]), start: null, end: null };
  const quoted = /\((\d{1,3})\s*'\)/.exec(text);
  if (quoted) return { minutes: Number(quoted[1]), start: null, end: null };
  if (/\b(?:ohne pause|keine pause|no break)\b/i.test(text))
    return { minutes: 0, start: null, end: null };
  return null;
}

/** Cells meaning "no shift" (day off, holiday, sick leave). */
export function isOffDayText(text: string): boolean {
  return /^\s*(?:frei|free|off|x|-|–|\/|u|urlaub|vacation|holiday|k|krank|sick|za|zeitausgleich|rt|ruhetag)\s*$/i.test(
    text,
  );
}
