import { addDays, detectWeekStart, isoWeekday, parseDate, weekdayFromText } from './dates.ts';
import { groupLines, overlapRatio } from './layout.ts';
import { looksLikeName, matchName, type NameMatch } from './names.ts';
import { isTimelineRoster, parseTimeline } from './timeline.ts';
import { isOffDayText, parseBreak, parseTimeRanges, type ParsedBreak } from './times.ts';
import type {
  Cell,
  ExtractedRow,
  Line,
  Member,
  PageText,
  ParseResult,
  RowIssue,
  RowMetadata,
} from './types.ts';

/**
 * Turns positioned roster text into reviewable shift rows.
 *
 * Two layouts are recognised:
 *  - GRID: a header row with weekday/date columns; one row per employee, each cell holds
 *    the shift(s) of that day ("08:00-16:30 P30", "frei", "22-6").
 *  - LIST: one shift per line ("Mo 01.12.2026  Anna Huber  08:00–16:30  Pause 30") or an
 *    employee heading followed by lines with dates and times.
 *  - TIMELINE: one section per day with a half-hour axis and coloured shift bars
 *    (see timeline.ts). Detected first, because its text alone looks like a list.
 *
 * Nothing here is trusted: every row carries a confidence and issues for the reviewer.
 */

export interface ParseOptions {
  members: readonly Member[];
  /** The processing date (YYYY-MM-DD), used to infer missing years. */
  reference: string;
  /** Original file name; may carry the week and year ("KW 45 VILLACH 26.pdf"). */
  filename?: string | null;
  /** Labels on shift bars that never name a working employee (managed per business). */
  ignoredLabels?: readonly string[];
}

interface RawRow {
  page: number;
  sourceText: string;
  name: string | null;
  date: string | null;
  dateCertainty: number;
  dateIssues: RowIssue[];
  start: string | null;
  end: string | null;
  timeCertainty: number;
  brk: ParsedBreak | null;
  textConfidence: number;
  extraIssues: RowIssue[];
  metadata?: RowMetadata;
}

interface Column {
  /** Left edge of the header text (left-aligned tables align cells to it). */
  left: number;
  date: string | null;
  certainty: number;
  issues: RowIssue[];
  x0: number;
  x1: number;
  center: number;
}

const DAY_CELL = (cell: Cell, reference: string) =>
  weekdayFromText(cell.text.split(/[\s,]/)[0] ?? '') !== null ||
  parseDate(cell.text, { reference }) !== null;

function resolveDate(
  text: string,
  context: { reference: string; year: number | null; weekStart: string | null },
): { date: string | null; certainty: number; issues: RowIssue[] } {
  const parsed = parseDate(text, { reference: context.reference, year: context.year });
  if (parsed) {
    const issues: RowIssue[] = [];
    if (parsed.yearInferred) issues.push({ code: 'dateInferred', severity: 'warning' });
    if (parsed.statedWeekday && parsed.statedWeekday !== isoWeekday(parsed.date)) {
      issues.push({ code: 'weekdayMismatch', severity: 'warning' });
    }
    return { date: parsed.date, certainty: parsed.certainty, issues };
  }
  const weekday = weekdayFromText(text.split(/[\s,]/)[0] ?? '');
  if (weekday && context.weekStart) {
    return {
      date: addDays(context.weekStart, weekday - 1),
      certainty: 0.85,
      issues: [{ code: 'dateInferred', severity: 'warning' }],
    };
  }
  return { date: null, certainty: 0, issues: [] };
}

// ---------------------------------------------------------------------------
// Grid layout
// ---------------------------------------------------------------------------

/**
 * Text that wraps inside one table cell appears as a separate line just below (no name,
 * small vertical gap). Such lines are merged into the line above; a full row gap means a
 * new table row (e.g. a split shift in a vertically merged name cell).
 */
function mergeWrappedLines(
  lines: Line[],
  headerIndexes: Set<number>,
): { line: Line; index: number }[] {
  const result: { line: Line; index: number }[] = [];
  lines.forEach((line, index) => {
    const previous = result[result.length - 1];
    const close =
      previous &&
      !headerIndexes.has(index) &&
      !headerIndexes.has(previous.index) &&
      previous.line.page === line.page &&
      previous.line.y - line.y <= line.height * 1.6;
    const startsLeft = line.cells.some(
      (c) => previous && c.x0 < (previous.line.cells[1]?.x0 ?? Infinity) - 1,
    );
    if (!previous || !close || startsLeft) {
      result.push({ line: { ...line, cells: line.cells.map((c) => ({ ...c })) }, index });
      return;
    }
    for (const cell of line.cells) {
      const above = previous.line.cells.find((c) => c.x0 <= cell.x1 && cell.x0 <= c.x1);
      if (above) {
        above.text = `${above.text} ${cell.text}`;
        above.x1 = Math.max(above.x1, cell.x1);
        above.confidence = Math.min(above.confidence, cell.confidence);
      } else {
        previous.line.cells.push({ ...cell });
      }
    }
    previous.line.text = previous.line.cells.map((c) => c.text).join(' | ');
  });
  return result;
}

/**
 * Columns a cell belongs to. Left-aligned cells start at a column's left edge. Text that
 * does not align is centred: either in one column or across several merged columns
 * (e.g. "Urlaub" written once across Thursday–Saturday).
 */
function targetColumns(cell: Cell, columns: Column[]): Column[] {
  const aligned = columns.find((c) => Math.abs(c.left - cell.x0) <= 3);
  if (aligned) return [aligned];

  const center = (cell.x0 + cell.x1) / 2;
  const widths = columns.slice(1).map((c, i) => c.left - columns[i]!.left);
  const average = widths.length ? widths.reduce((a, b) => a + b, 0) / widths.length : 80;
  const pad = 4;
  let best: { cols: Column[]; diff: number } | null = null;
  for (let i = 0; i < columns.length; i++) {
    for (let k = 1; k <= 3 && i + k <= columns.length; k++) {
      const boxLeft = columns[i]!.left - pad;
      const boxRight =
        i + k < columns.length
          ? columns[i + k]!.left - pad
          : columns[i + k - 1]!.left - pad + average;
      // Centred text in a left-aligned grid, or a centred grid (header centres).
      const diffs = [Math.abs((boxLeft + boxRight) / 2 - center)];
      if (k === 1) diffs.push(Math.abs(columns[i]!.center - center));
      const diff = Math.min(...diffs);
      if (cell.x1 - cell.x0 <= boxRight - boxLeft + pad && (!best || diff < best.diff - 0.5)) {
        best = { cols: columns.slice(i, i + k), diff };
      }
    }
  }
  if (best && best.diff <= average * 0.2) return best.cols;

  const covered = columns.filter((col) => overlapRatio(col.x0, col.x1, cell.x0, cell.x1) >= 0.5);
  if (covered.length > 0) return covered;
  return [
    columns.reduce((a, b) => (Math.abs(b.center - center) < Math.abs(a.center - center) ? b : a)),
  ];
}
function parseGrid(
  lines: Line[],
  headerIndexes: Set<number>,
  context: { reference: string; year: number | null; weekStart: string | null },
): RawRow[] {
  const rows: RawRow[] = [];
  let columns: Column[] = [];
  let firstColumnX = 0;
  let employee: string | null = null;
  const lastRowFor = new Map<string, RawRow>();

  mergeWrappedLines(lines, headerIndexes).forEach(({ line, index }) => {
    if (headerIndexes.has(index)) {
      const dayCells = line.cells.filter((c) => DAY_CELL(c, context.reference));
      const centers = dayCells.map((c) => (c.x0 + c.x1) / 2);
      columns = dayCells.map((cell, i) => {
        const center = centers[i]!;
        const left =
          i === 0 ? cell.x0 - (centers[1]! - center) / 2 : (centers[i - 1]! + center) / 2;
        const right =
          i === centers.length - 1
            ? cell.x1 + (center - centers[i - 1]!) / 2
            : (center + centers[i + 1]!) / 2;
        const resolved = resolveDate(cell.text, context);
        return { ...resolved, x0: left, x1: right, center, left: cell.x0 };
      });
      firstColumnX = columns[0]?.x0 ?? 0;
      employee = null;
      return;
    }
    if (columns.length === 0) return;

    const nameCells = line.cells.filter((c) => (c.x0 + c.x1) / 2 < firstColumnX);
    const dayCells = line.cells.filter((c) => (c.x0 + c.x1) / 2 >= firstColumnX);
    const nameText = nameCells
      .map((c) => c.text)
      .join(' ')
      .trim();
    if (nameText) {
      if (!looksLikeName(nameText)) {
        employee = null; // totals, footnotes, section titles
        return;
      }
      employee = nameText;
    }
    // A line without a name continues the employee above (vertically merged name cell).
    if (!employee || dayCells.length === 0) return;

    for (const cell of dayCells) {
      const targets = targetColumns(cell, columns);
      if (isOffDayText(cell.text)) continue;
      const ranges = parseTimeRanges(cell.text);
      const brk = parseBreak(cell.text);
      const merged = targets.length > 1;

      if (ranges.length === 0) {
        if (brk && targets.length === 1) {
          // A break written on its own line under the shift (multi-line cell).
          const previous = lastRowFor.get(`${employee}|${columns.indexOf(targets[0]!)}`);
          if (previous && !previous.brk) {
            previous.brk = brk;
            previous.sourceText = `${previous.sourceText} / ${cell.text}`;
            continue;
          }
        }
        // Something is written but it is not a shift we understand: show it, never drop it.
        for (const col of targets) {
          rows.push({
            page: line.page,
            sourceText: `${employee}: ${cell.text}`,
            name: employee,
            date: col.date,
            dateCertainty: col.certainty,
            dateIssues: col.issues,
            start: null,
            end: null,
            timeCertainty: 0.5,
            brk,
            textConfidence: cell.confidence,
            extraIssues: [{ code: 'unrecognizedCell', severity: 'warning' }],
          });
        }
        continue;
      }

      for (const col of targets) {
        ranges.forEach((range) => {
          const row: RawRow = {
            page: line.page,
            sourceText: `${employee}: ${cell.text}`,
            name: employee,
            date: col.date,
            dateCertainty: col.certainty,
            dateIssues: col.issues,
            start: range.start,
            end: range.end,
            timeCertainty: range.certainty,
            // With several shifts in one cell the break cannot be attributed reliably.
            brk: ranges.length === 1 ? brk : null,
            textConfidence: cell.confidence,
            extraIssues: merged ? [{ code: 'mergedCell', severity: 'warning' }] : [],
          };
          rows.push(row);
          lastRowFor.set(`${employee}|${columns.indexOf(col)}`, row);
        });
      }
    }
  });
  return rows;
}

// ---------------------------------------------------------------------------
// List layout
// ---------------------------------------------------------------------------
const STRIP_PATTERNS = [
  /\b\d{4}-\d{1,2}-\d{1,2}\b/g,
  /\b\d{1,2}[./]\d{1,2}[./]?(?:\d{2,4})?/g,
  /\b\d{1,2}\.?\s+(?:jan|feb|mär|mar|apr|mai|may|jun|jul|aug|sep|okt|oct|nov|dez|dec)[a-zäöü]*\.?(?:\s+\d{4})?/gi,
  /\b(?:pause|break|p)\s*:?\s*[\d:.,]+\s*(?:-\s*[\d:.]+)?\s*(?:min\.?|minuten|minutes|h|std\.?)?/gi,
  /\b\d{1,3}\s*(?:min\.?|minuten|minutes)\b/gi,
  /\d{1,2}(?:[:.h]\d{2})?\s*(?:-|–|—|bis|to)\s*\d{1,2}(?:[:.h]\d{2})?/gi,
  /\b(?:uhr|von|bis|ohne pause|keine pause)\b/gi,
];

function nameFromCells(
  cells: Cell[],
  members: readonly Member[],
  cache: Map<string, NameMatch>,
): string | null {
  const candidates = cells
    .map((c) => {
      let t = c.text;
      for (const p of STRIP_PATTERNS) t = t.replace(p, ' ');
      t = t
        .split(/\s+/)
        .filter((w) => !weekdayFromText(w))
        .join(' ')
        .replace(/[|;]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      return t;
    })
    .filter((t) => looksLikeName(t));
  if (candidates.length === 0) return null;
  const score = (t: string) => {
    if (!cache.has(t)) cache.set(t, matchName(t, members));
    return cache.get(t)!.score;
  };
  return candidates.reduce((best, t) => (score(t) > score(best) ? t : best));
}

function parseList(
  lines: Line[],
  context: { reference: string; year: number | null; weekStart: string | null },
  members: readonly Member[],
  cache: Map<string, NameMatch>,
): RawRow[] {
  const rows: RawRow[] = [];
  let current: string | null = null;
  for (const line of lines) {
    const ranges = parseTimeRanges(line.text);
    const dated = resolveDate(line.text, context);
    if (ranges.length === 0) {
      // An employee heading followed by that employee's shift lines.
      const heading = line.text.replace(/\|/g, ' ').trim();
      if (!dated.date && line.cells.length <= 2 && looksLikeName(heading)) current = heading;
      continue;
    }
    const name = nameFromCells(line.cells, members, cache) ?? current;
    const brk = parseBreak(line.text);
    const textConfidence = Math.min(...line.cells.map((c) => c.confidence));
    for (const range of ranges) {
      rows.push({
        page: line.page,
        sourceText: line.text,
        name,
        date: dated.date,
        dateCertainty: dated.certainty,
        dateIssues: dated.issues,
        start: range.start,
        end: range.end,
        timeCertainty: range.certainty,
        brk: ranges.length === 1 ? brk : null,
        textConfidence,
        extraIssues: [],
      });
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export function parseRoster(pages: readonly PageText[], options: ParseOptions): ParseResult {
  const ocr = pages.some((p) => p.source === 'ocr');
  if (isTimelineRoster(pages)) {
    const timeline = parseTimeline(pages, options);
    return finalize(timeline.rows, options, {
      layout: 'timeline',
      weekStart: timeline.weekStart,
      ocr,
      documentIssues: timeline.issues,
      document: timeline.document,
    });
  }

  const contentPages = pages.filter((p) => p.kind !== 'blank');
  const lines = contentPages.flatMap((p) => groupLines(p));

  // Header rows: at least three weekday/date cells.
  const headerIndexes = new Set<number>();
  lines.forEach((line, i) => {
    if (line.cells.filter((c) => DAY_CELL(c, options.reference)).length >= 3) headerIndexes.add(i);
  });

  // Week and year context from text above the first header (or the first lines).
  const firstHeader =
    headerIndexes.size > 0 ? Math.min(...headerIndexes) : Math.min(3, lines.length);
  const titleText = lines
    .slice(0, Math.max(firstHeader, 1))
    .map((l) => l.text)
    .join(' ');
  const weekStart = detectWeekStart(titleText, options.reference);
  const fullDate = parseDate(lines.map((l) => l.text).join(' '), { reference: options.reference });
  const year = weekStart
    ? Number(weekStart.slice(0, 4))
    : fullDate && !fullDate.yearInferred
      ? Number(fullDate.date.slice(0, 4))
      : null;
  const context = { reference: options.reference, year, weekStart };

  const cache = new Map<string, NameMatch>();
  const layout = headerIndexes.size > 0 ? 'grid' : 'list';
  const raw =
    layout === 'grid'
      ? parseGrid(lines, headerIndexes, context)
      : parseList(lines, context, options.members, cache);

  const documentIssues: RowIssue[] = [];
  if (layout === 'grid' && !weekStart && raw.some((r) => !r.date)) {
    documentIssues.push({ code: 'weekUnknown', severity: 'warning' });
  }
  const blank = pages.filter((p) => p.kind === 'blank').map((p) => p.pageNumber);
  if (blank.length > 0) documentIssues.push({ code: 'blankPagesSkipped', severity: 'info' });
  return finalize(
    raw.map((r) => ({ ...r, metadata: { importer: `pdf-${layout}`, ...(r.metadata ?? {}) } })),
    options,
    {
      layout,
      weekStart,
      ocr,
      documentIssues,
      document: { layout, skippedPages: blank.map((page) => ({ page, reason: 'blank' })) },
      cache,
    },
  );
}

/** Name matching, issues and confidence: identical for every layout (and importer). */
function finalize(
  raw: readonly RawRow[],
  options: ParseOptions,
  context: {
    layout: ParseResult['layout'];
    weekStart: string | null;
    ocr: boolean;
    documentIssues: RowIssue[];
    document: Record<string, unknown>;
    cache?: Map<string, NameMatch>;
  },
): ParseResult {
  const { ocr } = context;
  const cache = context.cache ?? new Map<string, NameMatch>();
  const seen = new Set<string>();
  const rows: ExtractedRow[] = raw.map((r, rowIndex) => {
    const issues: RowIssue[] = [...r.dateIssues, ...r.extraIssues];
    const match = r.name
      ? (cache.get(r.name) ?? matchName(r.name, options.members))
      : { membershipId: null, score: 0, candidates: [], ambiguous: false, exact: false };
    if (r.name) cache.set(r.name, match);

    if (!r.name) issues.push({ code: 'missingName', severity: 'error' });
    if (!match.membershipId) {
      issues.push({ code: 'unmatchedEmployee', severity: 'error' });
      if (match.ambiguous) issues.push({ code: 'ambiguousName', severity: 'warning' });
    } else if (!match.exact) {
      issues.push({ code: 'fuzzyName', severity: 'warning' });
    }
    if (!r.date) issues.push({ code: 'missingDate', severity: 'error' });
    if (!r.start) issues.push({ code: 'missingStart', severity: 'error' });
    if (!r.end) issues.push({ code: 'missingEnd', severity: 'error' });

    if (r.start && r.end) {
      let span = minutesOf(r.end) - minutesOf(r.start);
      if (span <= 0) {
        span += 24 * 60;
        issues.push({ code: 'overnight', severity: 'info' });
      }
      if (!r.brk && span > 6 * 60 && !issues.some((i) => i.code === 'breakMarkWithoutBreak'))
        issues.push({ code: 'missingBreak', severity: 'warning' });
      if (r.brk && r.brk.minutes >= span) issues.push({ code: 'breakTooLong', severity: 'error' });
    }
    if (ocr) issues.push({ code: 'ocrSource', severity: 'info' });

    const key = `${match.membershipId ?? r.name}|${r.date}|${r.start}|${r.end}`;
    if (seen.has(key)) issues.push({ code: 'duplicateRow', severity: 'warning' });
    seen.add(key);

    const nameFactor = match.membershipId ? match.score : r.name ? 0.5 : 0.3;
    const confidence =
      r.textConfidence *
      (r.date ? r.dateCertainty : 0.5) *
      (r.start && r.end ? r.timeCertainty : 0.4) *
      nameFactor *
      (r.extraIssues.some((i) => i.code === 'mergedCell') ? 0.9 : 1);
    const rounded = Math.max(0, Math.min(1, Math.round(confidence * 1000) / 1000));
    if (rounded < 0.75) issues.push({ code: 'lowConfidence', severity: 'warning' });

    return {
      rowIndex,
      page: r.page,
      sourceText: r.sourceText.slice(0, 2000),
      extractedName: r.name,
      matchedMembershipId: match.membershipId,
      candidates: match.candidates,
      shiftDate: r.date,
      startTime: r.start,
      endTime: r.end,
      breakMinutes: r.brk?.minutes ?? null,
      breakStart: r.brk?.start ?? null,
      breakEnd: r.brk?.end ?? null,
      confidence: rounded,
      issues,
      metadata: r.metadata ?? {},
    };
  });

  const documentIssues = [...context.documentIssues];
  if (rows.length === 0) documentIssues.push({ code: 'noShiftsFound', severity: 'error' });
  return {
    layout: rows.length > 0 ? context.layout : 'unknown',
    weekStart: context.weekStart,
    rows,
    issues: documentIssues,
    document: context.document,
  };
}
