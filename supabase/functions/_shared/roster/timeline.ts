import {
  addDays,
  isoWeekday,
  isoWeekStart,
  mondayOf,
  parseDate,
  weekdayFromText,
} from './dates.ts';
import { matchName, normalizeName } from './names.ts';
import { parseTimeRanges, type ParsedShiftTime } from './times.ts';
import type { FilledRect, Member, PageText, RowIssue, RowMetadata, TextItem } from './types.ts';

/**
 * TIMELINE rosters ("Balkenplan"): one section per day, a horizontal half-hour axis, and every
 * shift drawn as a coloured bar on that axis. Typical for plans built in a spreadsheet and
 * exported to PDF, e.g.
 *
 *   Mo 2.11.
 *   [ 6 30 7 30 8 30 … 24 30 ]                       ← axis row (grey header)
 *   [■■■■ 8  Davit  8:00-16:30 ■■■■][■■ 4 Sam 16:30-20:30 ■■]
 *   [ offen 9:00 bis 22:00 ]   [■■ 6 Nihal 16:30-22:30 ■■■■]
 *   [■■■ 8,5 Sam ■■■] P: [■ 7:30-16:30 ■]               ← gap in the bar = break
 *
 * Facts that make this work (verified on real Villach plans, see docs/PDF_IMPORT.md):
 *  - Bars are filled rectangles; a gap inside a bar of one colour is the break, "P:" is
 *    printed in that gap (sometimes it is missing, the gap is not).
 *  - The leading number is the paid hours: duration − paid hours = break minutes.
 *  - Columns are NOT evenly wide, and they differ between documents, so x → time is
 *    calibrated per page from bars whose times are printed, not from the header.
 *  - Colours carry no meaning; they are kept as metadata only.
 *  - An "offen 9:00 bis 22:00" box shows opening hours and is not a shift.
 *  - Text right of the timeline is a staff list, text above the first day is notes.
 */

export interface TimelineRow {
  page: number;
  sourceText: string;
  name: string | null;
  /** The member chosen for `name` while separating it from extra labels (may be null). */
  date: string | null;
  dateCertainty: number;
  dateIssues: RowIssue[];
  start: string | null;
  end: string | null;
  timeCertainty: number;
  brk: { minutes: number; start: string | null; end: string | null } | null;
  textConfidence: number;
  extraIssues: RowIssue[];
  metadata: RowMetadata;
}

export interface TimelineResult {
  rows: TimelineRow[];
  weekStart: string | null;
  issues: RowIssue[];
  document: Record<string, unknown>;
}

export interface TimelineOptions {
  members: readonly Member[];
  reference: string;
  /** Original file name, e.g. "KW 45 VILLACH 26.pdf" (week and year hints). */
  filename?: string | null;
  /** Labels printed on bars that never mean a shift (e.g. visiting managers). */
  ignoredLabels?: readonly string[];
}

// ---------------------------------------------------------------------------
// Small helpers

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};
const pad = (n: number) => String(n).padStart(2, '0');
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toClock = (m: number) =>
  `${pad(Math.floor((((m % 1440) + 1440) % 1440) / 60))}:${pad(((m % 60) + 60) % 60)}`;
const snap = (m: number, step: number) => Math.round(m / step) * step;
const centerX = (i: TextItem) => i.x + i.width / 2;

/** White and near-white fills are cell backgrounds, not bars. */
const isBackground = (color: string) => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return false;
  return [m[1], m[2], m[3]].every((c) => parseInt(c!, 16) >= 0xf0);
};

/** Bars are solid boxes; cell borders are drawn as ~1pt rectangles and are ignored. */
const isBarShape = (s: FilledRect) =>
  !isBackground(s.color) && s.x1 - s.x0 >= 2 && s.y1 - s.y0 >= 2;

const AXIS_TOKEN = /^\d{1,2}$/;
const HOURS_TOKEN = /^(\d{1,2})(?:[,.](\d{1,2}))?$/;
const BREAK_MARK = /^(?:p|pause|break)\s*:?$/i;
const OPENING = /\b(?:offen|ge(?:ö|oe)ffnet|(?:ö|oe)ffnungszeit(?:en)?|open(?:ing)?)\b/i;

// ---------------------------------------------------------------------------
// Detection

interface AxisRow {
  y: number;
  height: number;
  items: TextItem[];
}

function axisRows(page: PageText): AxisRow[] {
  const items = page.items.filter((i) => i.str.trim().length > 0);
  const height = median(items.map((i) => i.height).filter((h) => h > 0)) || 6;
  const rows: TextItem[][] = [];
  for (const item of [...items].sort((a, b) => b.y - a.y)) {
    const row = rows.find((r) => Math.abs(r[0]!.y - item.y) <= height * 0.4);
    if (row) row.push(item);
    else rows.push([item]);
  }
  return rows
    .map((r) => {
      const numeric = r.filter((i) => AXIS_TOKEN.test(i.str.trim()));
      return { y: median(r.map((i) => i.y)), height, items: numeric.sort((a, b) => a.x - b.x) };
    })
    .filter((r) => {
      // A run of ≥ 12 small numbers that are mostly hours or "30".
      if (r.items.length < 12) return false;
      const halves = r.items.filter((i) => i.str.trim() === '30').length;
      return halves >= r.items.length * 0.3;
    });
}

/** True when the pages look like a timeline roster (≥ 2 day axes and coloured bars). */
export function isTimelineRoster(pages: readonly PageText[]): boolean {
  return pages.some((p) => (p.shapes ?? []).some(isBarShape) && axisRows(p).length >= 2);
}

// ---------------------------------------------------------------------------
// Calibration: x position → minutes since midnight, per page

interface Anchor {
  x: number;
  minutes: number;
}

export interface TimeScale {
  toMinutes(x: number): number;
  toX(minutes: number): number;
  /** Width of a 30-minute slot around `minutes` (for tolerances). */
  slotWidth(minutes: number): number;
  source: 'bars' | 'header';
  anchors: number;
}

/** Piecewise-linear, monotonic mapping through anchors (median x per time value). */
export function buildScale(raw: readonly Anchor[], source: TimeScale['source']): TimeScale | null {
  const byMinute = new Map<number, number[]>();
  for (const a of raw) byMinute.set(a.minutes, [...(byMinute.get(a.minutes) ?? []), a.x]);
  let points = [...byMinute.entries()]
    .map(([minutes, xs]) => ({ minutes, x: median(xs), weight: xs.length }))
    .sort((a, b) => a.minutes - b.minutes);
  // Drop anchors that break monotonicity (a misdrawn bar): repeatedly remove the point that
  // contradicts the most others, preferring the less supported one on a tie.
  for (;;) {
    const conflicts = points.map(
      (p) => points.filter((q) => (q.minutes - p.minutes) * (q.x - p.x) <= 0 && q !== p).length,
    );
    const worst = Math.max(...conflicts);
    if (worst === 0 || points.length <= 2) break;
    let drop = -1;
    conflicts.forEach((c, i) => {
      if (c === worst && (drop < 0 || points[i]!.weight < points[drop]!.weight)) drop = i;
    });
    points = points.filter((_, i) => i !== drop);
  }
  if (points.length < 2) return null;

  const interpolate = (
    value: number,
    from: (p: (typeof points)[number]) => number,
    to: (p: (typeof points)[number]) => number,
  ) => {
    let i = points.findIndex((p) => from(p) >= value);
    if (i <= 0) i = i === 0 ? 1 : points.length - 1;
    const a = points[i - 1]!;
    const b = points[i]!;
    return to(a) + ((value - from(a)) * (to(b) - to(a))) / (from(b) - from(a));
  };
  const scale: TimeScale = {
    toMinutes: (x) =>
      interpolate(
        x,
        (p) => p.x,
        (p) => p.minutes,
      ),
    toX: (m) =>
      interpolate(
        m,
        (p) => p.minutes,
        (p) => p.x,
      ),
    slotWidth: (m) => Math.abs(scale.toX(m + 15) - scale.toX(m - 15)),
    source,
    anchors: points.length,
  };
  return scale;
}

/**
 * Fallback scale from the axis labels: label i ends at (first hour + i × 30 min). Labels are
 * right-aligned in their cell. Only used when too few bars have printed times; less exact.
 */
function headerScale(axis: AxisRow): TimeScale | null {
  const first = Number(axis.items[0]?.str.trim());
  if (!Number.isFinite(first) || first > 23) return null;
  const anchors = axis.items.map((i, k) => ({ x: i.x + i.width, minutes: first * 60 + k * 30 }));
  return buildScale(anchors, 'header');
}

// ---------------------------------------------------------------------------
// Bars

interface Segment {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  color: string;
}

interface Bar {
  color: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Gaps between the bar's segments (break candidates), in x. */
  gaps: [number, number][];
  items: TextItem[];
}

/** Rectangles on one bar row, merged into bars: touching same colour = one segment; a short
 * same-colour gap with nothing drawn in it = a break inside the bar. */
function barsOfRow(rects: FilledRect[], maxGap: number): Bar[] {
  const sorted = [...rects].sort((a, b) => a.x0 - b.x0);
  const segments: Segment[] = [];
  for (const r of sorted) {
    const last = segments[segments.length - 1];
    if (last && last.color === r.color && r.x0 - last.x1 <= 0.6) last.x1 = Math.max(last.x1, r.x1);
    else segments.push({ ...r });
  }
  const bars: Bar[] = [];
  for (const s of segments) {
    const last = bars[bars.length - 1];
    const gap = last ? s.x0 - last.x1 : Infinity;
    if (last && last.color === s.color && gap > 0.6 && gap <= maxGap) {
      last.gaps.push([last.x1, s.x0]);
      last.x1 = s.x1;
    } else {
      bars.push({ color: s.color, x0: s.x0, x1: s.x1, y0: s.y0, y1: s.y1, gaps: [], items: [] });
    }
  }
  return bars;
}

/** Longer than this, a second time range on a bar is never read as a break. */
const MAX_PRINTED_BREAK = 120;

const rangeMinutes = (t: ParsedShiftTime): [number, number] => {
  const start = toMinutes(t.start);
  return [start, toMinutes(t.end) + (t.overnight ? 1440 : 0)];
};

/**
 * Some plans print the break as a bare range on the bar ("P: | 14:30-15 | 12:00-20:30").
 * A short range lying inside a longer one on the same bar is that break, never the shift.
 * So is a lone short range on a bar whose paid hours are clearly longer than the range.
 */
function readTimes(items: readonly TextItem[]) {
  const all = items.flatMap((item) => parseTimeRanges(item.str).map((time) => ({ item, time })));
  const paid = items
    .map((i) => HOURS_TOKEN.exec(i.str.trim()))
    .filter((m) => m !== null)
    .map((m) => (Number(m[1]) + (m[2] ? Number(`0.${m[2]}`) : 0)) * 60)[0];
  const isBreak = ({ time }: (typeof all)[number]) => {
    const [start, end] = rangeMinutes(time);
    if (end - start > MAX_PRINTED_BREAK) return false;
    if (all.length === 1) return paid !== undefined && paid > end - start + 30;
    return all.some(({ time: other }) => {
      const [from, to] = rangeMinutes(other);
      return from <= start && end <= to && to - from > end - start;
    });
  };
  const breaks = all.filter(isBreak);
  return {
    shifts: all.filter((r) => !breaks.includes(r)),
    breaks: breaks.map((r) => r.time),
  };
}

/** Splits a bar that holds several printed time ranges at its gaps (two shifts, same colour). */
function splitByTimes(bar: Bar): Bar[] {
  const { shifts } = readTimes(bar.items);
  const ranges = [...new Set(shifts.map((r) => r.item))];
  if (ranges.length < 2 || bar.gaps.length === 0) return [bar];
  const result: Bar[] = [];
  let current: Bar = { ...bar, gaps: [], items: [] };
  const cuts = [...bar.gaps].sort((a, b) => a[0] - b[0]);
  for (const [g0, g1] of cuts) {
    const left = bar.items.filter((i) => centerX(i) >= current.x0 && centerX(i) < g1);
    const leftRanges = left.filter((i) => ranges.includes(i)).length;
    if (leftRanges >= 1 && ranges.some((r) => centerX(r) > g1)) {
      result.push({ ...current, x1: g0, items: left });
      current = { ...bar, x0: g1, gaps: [], items: [] };
    } else {
      current.gaps.push([g0, g1]);
    }
  }
  current.items = bar.items.filter((i) => centerX(i) >= current.x0);
  result.push(current);
  return result;
}

// ---------------------------------------------------------------------------
// Names: the employee is the first name on the bar; anything after it is an extra label.

interface NameSplit {
  name: string | null;
  extraLabels: string[];
  ignoredLabels: string[];
}

function splitNames(
  texts: string[],
  members: readonly Member[],
  ignored: ReadonlySet<string>,
): NameSplit {
  const tokens = texts.flatMap((t) => t.split(/\s+/).filter(Boolean));
  // Ignored labels may be phrases ("Arash Philipp"): drop every matching run of tokens.
  const phrases = [...ignored].map((p) => p.split(' ')).sort((a, b) => b.length - a.length);
  const ignoredLabels: string[] = [];
  const kept: string[] = [];
  for (let i = 0; i < tokens.length;) {
    const hit = phrases.find(
      (p) =>
        p.length > 0 &&
        i + p.length <= tokens.length &&
        p.every((w, k) => normalizeName(tokens[i + k]!) === w),
    );
    if (hit) {
      ignoredLabels.push(tokens.slice(i, i + hit.length).join(' '));
      i += hit.length;
    } else {
      kept.push(tokens[i]!);
      i += 1;
    }
  }
  if (kept.length === 0) return { name: null, extraLabels: [], ignoredLabels };
  // Longest leading run of tokens that matches a member; else the first printed text item.
  for (let k = kept.length; k >= 1; k--) {
    const candidate = kept.slice(0, k).join(' ');
    if (matchName(candidate, members).membershipId) {
      return { name: candidate, extraLabels: rest(kept.slice(k)), ignoredLabels };
    }
  }
  const firstText = texts.find((t) => t.split(/\s+/).some((w) => kept.includes(w))) ?? kept[0]!;
  const firstTokens = firstText.split(/\s+/).filter((w) => kept.includes(w));
  return {
    name: firstTokens.join(' '),
    extraLabels: rest(kept.slice(firstTokens.length)),
    ignoredLabels,
  };
}
const rest = (tokens: string[]) => (tokens.length > 0 ? [tokens.join(' ')] : []);

// ---------------------------------------------------------------------------
// Week, dates, notes

/** "KW 45 VILLACH 26.pdf" → week 45 of 2026. */
export function weekFromFilename(filename: string | null | undefined): string | null {
  if (!filename) return null;
  const m =
    /\b(?:KW|CW|Woche|Week)[\s_-]*(\d{1,2})(?!\d)(?:.*?(?:^|[^\d])(20\d{2}|\d{2})(?!\d))?/i.exec(
      filename.replace(/\.pdf$/i, ''),
    );
  if (!m?.[2]) return null;
  const year = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  return isoWeekStart(year, Number(m[1]));
}

interface DayLabel {
  weekday: number | null;
  text: string;
  y: number;
}

const WEEKDAY_CODES: Record<string, number> = { mo: 1, di: 2, mi: 3, do: 4, fr: 5, sa: 6, so: 7 };

/** "Urlaub in dieser Woche: Patrick MO-DO" → [{ name: Patrick, from: 1, to: 4 }]. */
function vacations(notes: string[]): { name: string; from: number; to: number; text: string }[] {
  const result: { name: string; from: number; to: number; text: string }[] = [];
  for (const note of notes) {
    const m = /urlaub[^:]*:\s*(.+)$/i.exec(note);
    if (!m) continue;
    for (const part of m[1]!.split(/[,;]/)) {
      const v =
        /^\s*(.+?)\s+(mo|di|mi|do|fr|sa|so)\w*\s*(?:-|–|bis)\s*(mo|di|mi|do|fr|sa|so)\w*\s*$/i.exec(
          part,
        );
      if (v) {
        result.push({
          name: v[1]!.trim(),
          from: WEEKDAY_CODES[v[2]!.toLowerCase()]!,
          to: WEEKDAY_CODES[v[3]!.toLowerCase()]!,
          text: part.trim(),
        });
      }
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Parser

export function parseTimeline(
  pages: readonly PageText[],
  options: TimelineOptions,
): TimelineResult {
  const ignored = new Set((options.ignoredLabels ?? []).map(normalizeName).filter(Boolean));
  const rows: TimelineRow[] = [];
  const issues: RowIssue[] = [];
  const notes: string[] = [];
  const staffList: string[] = [];
  const openingHours: Record<string, unknown>[] = [];
  const skippedPages: { page: number; reason: string }[] = [];
  const scales: Record<string, unknown>[] = [];

  interface Section {
    page: number;
    label: DayLabel;
    rows: { band: [number, number]; bars: Bar[] }[];
  }
  const sections: Section[] = [];
  const pageScales = new Map<number, TimeScale | null>();

  for (const page of pages) {
    if (
      page.kind === 'blank' ||
      (page.items.length === 0 && (page.shapes ?? []).every((s) => isBackground(s.color)))
    ) {
      skippedPages.push({ page: page.pageNumber, reason: 'blank' });
      continue;
    }
    const axes = axisRows(page).sort((a, b) => b.y - a.y);
    if (axes.length === 0) {
      skippedPages.push({ page: page.pageNumber, reason: 'noTimeline' });
      continue;
    }
    const height = axes[0]!.height;
    const left = Math.min(...axes.map((a) => a.items[0]!.x)) - height * 2;
    const right =
      Math.max(
        ...axes.map((a) => a.items[a.items.length - 1]!.x + a.items[a.items.length - 1]!.width),
      ) +
      height * 0.2;
    const items = page.items.filter((i) => i.str.trim().length > 0);

    // Day label: weekday text just above each axis row.
    const labels: DayLabel[] = axes.map((axis) => {
      const above = items
        .filter((i) => i.y > axis.y + height * 0.3 && i.y <= axis.y + height * 2.2 && i.x < right)
        .filter((i) => weekdayFromText(i.str.trim().split(/\s+/)[0] ?? '') !== null)
        .sort((a, b) => a.y - b.y);
      const label = above[0];
      return {
        weekday: label ? weekdayFromText(label.str.trim().split(/\s+/)[0]!) : null,
        text: label?.str.trim() ?? '',
        y: label?.y ?? axis.y + height,
      };
    });

    // Notes above the first day; staff list right of the timeline.
    const topY = labels[0]!.y + height * 0.5;
    notes.push(
      ...textLines(
        items.filter((i) => i.y > topY && i.x < right),
        height,
      ),
    );
    for (const line of textLines(
      items.filter((i) => i.x >= right),
      height,
    )) {
      if (/unterschrift|signature/i.test(line)) continue;
      staffList.push(line);
    }

    const bars = (page.shapes ?? []).filter(
      (s) => isBarShape(s) && s.x0 >= left - height && s.x1 <= right + height * 2,
    );
    const pageSections: Section[] = [];
    axes.forEach((axis, k) => {
      const top = axis.y - height * 0.2; // below the axis text
      const bottom = k + 1 < axes.length ? labels[k + 1]!.y + height : -Infinity;
      // Group bar rectangles of this section into rows (same vertical band).
      const inSection = bars.filter(
        (s) => s.y1 <= top + height * 0.6 && s.y0 > bottom - height * 0.2,
      );
      const bands: [number, number][] = [];
      for (const s of inSection.sort((a, b) => b.y0 - a.y0)) {
        if (!bands.some(([y0, y1]) => Math.abs(y0 - s.y0) < 1 && Math.abs(y1 - s.y1) < 1))
          bands.push([s.y0, s.y1]);
      }
      const sectionRows = bands.map((band) => {
        const rects = inSection.filter(
          (s) => Math.abs(s.y0 - band[0]) < 1 && Math.abs(s.y1 - band[1]) < 1,
        );
        const rowBars = barsOfRow(rects, height * 12);
        const rowItems = items.filter((i) => {
          const mid = i.y + i.height * 0.3;
          return mid >= band[0] - 0.8 && mid <= band[1] + 0.8 && i.x < right;
        });
        for (const item of rowItems) {
          const c = centerX(item);
          const bar =
            rowBars.find((b) => c >= b.x0 && c <= b.x1) ??
            // Text that overflows a bar edge belongs to the nearest bar within a few points.
            rowBars
              .map((b) => ({ b, d: c < b.x0 ? b.x0 - c : c - b.x1 }))
              .filter((x) => x.d <= height * 3)
              .sort((a, b) => a.d - b.d)[0]?.b;
          bar?.items.push(item);
        }
        return { band, bars: rowBars.flatMap(splitByTimes) };
      });
      pageSections.push({ page: page.pageNumber, label: labels[k]!, rows: sectionRows });
    });

    // Calibrate this page from bars with printed times.
    const anchors: Anchor[] = [];
    for (const s of pageSections)
      for (const r of s.rows)
        for (const b of r.bars) {
          const times = readTimes(b.items).shifts.map((r) => r.time);
          if (times.length !== 1 || b.items.some((i) => OPENING.test(i.str))) continue;
          const t = times[0]!;
          const start = toMinutes(t.start);
          const end = toMinutes(t.end) + (t.overnight ? 1440 : 0);
          anchors.push({ x: b.x0, minutes: start }, { x: b.x1, minutes: end });
        }
    // Bars are drawn on half-hour columns: a 7:45 shift starts in the 7:30 column. Only edges at
    // :00/:30 are exact column positions, so only they calibrate (when there are enough).
    const exact = anchors.filter((a) => a.minutes % 30 === 0);
    let scale = buildScale(exact.length >= 6 ? exact : anchors, 'bars');
    if (!scale || scale.anchors < 3) scale = headerScale(axes[0]!) ?? scale;
    pageScales.set(page.pageNumber, scale);
    scales.push({
      page: page.pageNumber,
      source: scale?.source ?? null,
      anchors: scale?.anchors ?? 0,
    });
    sections.push(...pageSections);
  }

  // Week: from the file name, else from the day labels' dates.
  const fromFile = weekFromFilename(options.filename);
  const labelDates = sections
    .map((s) => parseDate(s.label.text, { reference: options.reference }))
    .filter((d): d is NonNullable<typeof d> => d !== null);
  const mondays = labelDates.map((d) => mondayOf(d.date));
  const commonMonday = mondays.sort(
    (a, b) => mondays.filter((m) => m === b).length - mondays.filter((m) => m === a).length,
  )[0];
  const weekStart = fromFile ?? commonMonday ?? null;
  const year = weekStart ? Number(weekStart.slice(0, 4)) : null;
  if (!weekStart) issues.push({ code: 'weekUnknown', severity: 'warning' });

  const vacationList = vacations(notes);

  sections.forEach((section, index) => {
    // Date: printed label checked against the week; the week + weekday wins on conflict.
    const printed = parseDate(section.label.text, { reference: options.reference, year });
    const weekday = section.label.weekday ?? (sections.length === 7 ? index + 1 : null);
    const expected = weekStart && weekday ? addDays(weekStart, weekday - 1) : null;
    let date: string | null = expected ?? printed?.date ?? null;
    const dateIssues: RowIssue[] = [];
    let certainty = expected ? 1 : printed ? printed.certainty : 0;
    if (printed && expected && printed.date !== expected) {
      dateIssues.push({ code: 'dateConflict', severity: 'warning' });
      certainty = 0.8;
    } else if (!section.label.weekday) {
      dateIssues.push({ code: 'dateInferred', severity: 'warning' });
      certainty = 0.85;
    } else if (!expected && printed?.yearInferred) {
      dateIssues.push({ code: 'dateInferred', severity: 'warning' });
    }
    if (!fromFile && printed && weekday && isoWeekday(printed.date) !== weekday) {
      date = null; // label contradicts itself and no week to settle it
    }

    const scale = pageScales.get(section.page) ?? null;
    for (const row of section.rows) {
      for (const bar of row.bars) {
        const ordered = [...bar.items].sort((a, b) => a.x - b.x);
        const sourceText = ordered.map((i) => i.str.trim()).join(' | ');
        const geometry = {
          x0: round1(bar.x0),
          x1: round1(bar.x1),
          y0: round1(bar.y0),
          y1: round1(bar.y1),
          gaps: bar.gaps.map(([a, b]) => [round1(a), round1(b)]),
        };

        if (ordered.some((i) => OPENING.test(i.str))) {
          const t = ordered.flatMap((i) => parseTimeRanges(i.str))[0];
          openingHours.push({
            date,
            text: sourceText,
            open: t?.start ?? null,
            close: t?.end ?? null,
            color: bar.color,
          });
          continue;
        }

        const ranges = readTimes(ordered);
        const times = ranges.shifts.map((r) => r.time);
        let hours: number | null = null;
        let breakMark = false;
        const nameTexts: string[] = [];
        for (const item of ordered) {
          const text = item.str.trim();
          if (parseTimeRanges(text).length > 0) continue;
          const h = HOURS_TOKEN.exec(text);
          if (h && hours === null) {
            const value = Number(h[1]) + (h[2] ? Number(`0.${h[2]}`) : 0);
            if (value > 0 && value <= 16) hours = value;
            continue;
          }
          if (BREAK_MARK.test(text)) {
            breakMark = true;
            continue;
          }
          if (/[A-Za-zÄÖÜäöüß]{2,}/.test(text)) nameTexts.push(text);
        }
        // Empty decoration bars (no text at all) are not shifts.
        if (ordered.length === 0) continue;

        const extraIssues: RowIssue[] = [];
        const names = splitNames(nameTexts, options.members, ignored);
        if (names.extraLabels.length > 0)
          extraIssues.push({ code: 'extraLabel', severity: 'warning' });

        // Times: printed text wins; the bar geometry checks it or fills in.
        let start: string | null = null;
        let end: string | null = null;
        let timeCertainty = 1;
        const barStart = scale ? scale.toMinutes(bar.x0) : null;
        const barEnd = scale ? scale.toMinutes(bar.x1) : null;
        if (times.length >= 1) {
          start = times[0]!.start;
          end = times[0]!.end;
          timeCertainty = times[0]!.certainty;
          if (times.length > 1) extraIssues.push({ code: 'multipleTimes', severity: 'warning' });
          if (scale && barStart !== null && barEnd !== null) {
            const s = toMinutes(start);
            const e = toMinutes(end) + (times[0]!.overnight ? 1440 : 0);
            // Tolerance: half a slot (15 min) at the bar's position, but at least 20 minutes.
            const off = Math.max(Math.abs(barStart - s), Math.abs(barEnd - e));
            if (off > 20) {
              extraIssues.push({ code: 'barTimeMismatch', severity: 'warning' });
              timeCertainty *= 0.85;
            }
          }
        } else if (scale && barStart !== null && barEnd !== null) {
          start = toClock(snap(barStart, 15));
          end = toClock(snap(barEnd, 15));
          timeCertainty = scale.source === 'bars' ? 0.7 : 0.55;
          extraIssues.push({ code: 'timesFromBar', severity: 'warning' });
        }

        // Break: gap in the bar (position) and printed paid hours (length).
        let brk: TimelineRow['brk'] = null;
        let breakSource: string | null = null;
        const gapTimes =
          scale && bar.gaps.length > 0
            ? bar.gaps.map(
                ([a, b]) => [snap(scale.toMinutes(a), 15), snap(scale.toMinutes(b), 15)] as const,
              )
            : [];
        const gapMinutes = gapTimes.reduce((sum, [a, b]) => sum + Math.max(0, b - a), 0);
        let span: number | null = null;
        if (start && end) {
          span = toMinutes(end) - toMinutes(start);
          if (span <= 0) span += 1440;
        }
        const fromHours = span !== null && hours !== null ? Math.round(span - hours * 60) : null;
        const gapStart = gapTimes[0] ? gapTimes[0][0] : null;

        if (fromHours !== null && fromHours < 0) {
          extraIssues.push({ code: 'hoursMismatch', severity: 'warning' });
        }
        // A printed break range is more exact than the drawn gap; paid hours must not contradict it.
        const written = ranges.breaks[0] ?? null;
        const writtenMinutes = written ? rangeMinutes(written)[1] - rangeMinutes(written)[0] : 0;
        if (written && (fromHours === null || Math.abs(fromHours - writtenMinutes) <= 10)) {
          brk = { minutes: writtenMinutes, start: written.start, end: written.end };
          breakSource = 'printed';
        } else if (fromHours !== null && fromHours >= 0) {
          if (written) extraIssues.push({ code: 'breakConflict', severity: 'warning' });
          if (gapTimes.length > 0) {
            if (Math.abs(fromHours - gapMinutes) <= 10 && fromHours > 0) {
              brk = {
                minutes: fromHours,
                start: toClock(gapStart!),
                end: toClock(gapStart! + fromHours),
              };
              breakSource = 'barGapAndHours';
            } else {
              brk = { minutes: fromHours, start: null, end: null };
              breakSource = 'hours';
              if (!written) extraIssues.push({ code: 'breakConflict', severity: 'warning' });
            }
          } else {
            brk = { minutes: fromHours, start: null, end: null };
            breakSource = 'hours';
            if (fromHours > 0) extraIssues.push({ code: 'breakPositionUnknown', severity: 'info' });
          }
        } else if (gapTimes.length > 0 && gapMinutes > 0) {
          brk = {
            minutes: gapMinutes,
            start: toClock(gapStart!),
            end: toClock(gapStart! + gapMinutes),
          };
          breakSource = 'barGap';
          extraIssues.push({ code: 'breakFromBarOnly', severity: 'warning' });
        }
        if (breakMark && (!brk || brk.minutes === 0)) {
          extraIssues.push({ code: 'breakMarkWithoutBreak', severity: 'warning' });
        }

        // Vacation notes ("Urlaub in dieser Woche: Patrick MO-DO").
        if (names.name && weekday) {
          const onLeave = vacationList.find(
            (v) =>
              weekday >= v.from &&
              weekday <= v.to &&
              normalizeName(names.name!).split(' ').includes(normalizeName(v.name).split(' ')[0]!),
          );
          if (onLeave) extraIssues.push({ code: 'duringVacation', severity: 'warning' });
        }

        rows.push({
          page: section.page,
          sourceText,
          name: names.name,
          date,
          dateCertainty: certainty,
          dateIssues: [...dateIssues],
          start,
          end,
          timeCertainty,
          brk,
          textConfidence: 1,
          extraIssues,
          metadata: {
            importer: 'pdf-timeline',
            dayLabel: section.label.text,
            printedDate: printed?.date ?? null,
            color: bar.color,
            bar: geometry,
            barTimes:
              barStart !== null && barEnd !== null
                ? { start: toClock(Math.round(barStart)), end: toClock(Math.round(barEnd)) }
                : null,
            printedHours: hours,
            breakMark,
            breakSource,
            breakGaps: gapTimes.map(([a, b]) => ({ start: toClock(a), end: toClock(b) })),
            extraLabels: names.extraLabels,
            ignoredLabels: names.ignoredLabels,
            scale: scale?.source ?? null,
          },
        });
      }
    }
  });

  if (skippedPages.some((p) => p.reason === 'blank'))
    issues.push({ code: 'blankPagesSkipped', severity: 'info' });

  return {
    rows,
    weekStart,
    issues,
    document: {
      layout: 'timeline',
      weekSource: fromFile ? 'filename' : commonMonday ? 'dayLabels' : null,
      notes,
      staffList: joinStaffList(staffList),
      openingHours,
      vacations: vacationList,
      skippedPages,
      scales,
    },
  };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The staff list prints first and last names on two lines; keep it as printed. */
function joinStaffList(lines: string[]): string[] {
  return lines.filter((l) => l.length > 0);
}

/** Items joined into text lines, top to bottom ("Urlaub in dieser Woche: Patrick MO-DO"). */
function textLines(items: readonly TextItem[], height: number): string[] {
  const lines: TextItem[][] = [];
  for (const item of [...items].sort((a, b) => b.y - a.y)) {
    const line = lines.find((l) => Math.abs(l[0]!.y - item.y) <= height * 0.4);
    if (line) line.push(item);
    else lines.push([item]);
  }
  return lines.map((l) =>
    l
      .sort((a, b) => a.x - b.x)
      .map((i) => i.str.trim())
      .join(' ')
      .trim(),
  );
}
