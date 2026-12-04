/**
 * Review rules for extracted rows. Mirrors the database trigger
 * (private.validate_import_row) for instant feedback; the database re-checks on save and
 * confirm_pdf_import re-checks everything again.
 */

export type RowStatus = 'pending' | 'approved' | 'rejected' | 'imported';

export interface RowIssue {
  code: string;
  severity: 'error' | 'warning' | 'info';
}

export interface ReviewRow {
  id: string;
  rowIndex: number;
  extractedName: string | null;
  matchedMembershipId: string | null;
  shiftDate: string | null;
  startTime: string | null;
  endTime: string | null;
  breakMinutes: number | null;
  /** HH:MM when the break position is known (from the PDF or set by the manager). */
  breakStart?: string | null;
  confidence: number;
  reviewStatus: RowStatus;
  issues: RowIssue[];
}

const STRUCTURAL = new Set([
  'unmatchedEmployee',
  'missingDate',
  'missingStart',
  'missingEnd',
  'zeroLength',
  'breakTooLong',
  'breakOutsideShift',
]);

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Blocking problems computed from the current field values. */
export function blockingIssues(row: Omit<ReviewRow, 'issues' | 'id' | 'rowIndex'>): RowIssue[] {
  const issues: RowIssue[] = [];
  if (!row.matchedMembershipId) issues.push({ code: 'unmatchedEmployee', severity: 'error' });
  if (!row.shiftDate) issues.push({ code: 'missingDate', severity: 'error' });
  if (!row.startTime) issues.push({ code: 'missingStart', severity: 'error' });
  if (!row.endTime) issues.push({ code: 'missingEnd', severity: 'error' });
  if (row.startTime && row.endTime) {
    if (row.startTime.slice(0, 5) === row.endTime.slice(0, 5)) {
      issues.push({ code: 'zeroLength', severity: 'error' });
    } else {
      let span = minutes(row.endTime) - minutes(row.startTime);
      if (span <= 0) span += 24 * 60;
      if ((row.breakMinutes ?? 0) >= span) issues.push({ code: 'breakTooLong', severity: 'error' });
      if (row.breakStart && (row.breakMinutes ?? 0) > 0) {
        const start = minutes(row.startTime);
        let at = minutes(row.breakStart);
        if (at < start) at += 24 * 60;
        if (at + (row.breakMinutes ?? 0) > start + span) {
          issues.push({ code: 'breakOutsideShift', severity: 'error' });
        }
      }
    }
  }
  return issues;
}

/** Facts about how a row was read, for display. Unknown or missing values become null. */
export interface RowDetails {
  importer: string | null;
  /** Bar colour as drawn (#rrggbb). Has no meaning; shown so rows can be found in the PDF. */
  color: string | null;
  dayLabel: string | null;
  printedDate: string | null;
  printedHours: number | null;
  barTimes: { start: string; end: string } | null;
  breakSource: 'printed' | 'barGapAndHours' | 'hours' | 'barGap' | null;
  breakGaps: { start: string; end: string }[];
  extraLabels: string[];
  ignoredLabels: string[];
}

const str = (v: unknown) => (typeof v === 'string' && v.length > 0 ? v : null);
const strings = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
const span = (v: unknown) => {
  const o = v as { start?: unknown; end?: unknown } | null;
  return o && typeof o.start === 'string' && typeof o.end === 'string'
    ? { start: o.start, end: o.end }
    : null;
};

export function rowDetails(metadata: Record<string, unknown> | null | undefined): RowDetails {
  const m = metadata ?? {};
  const source = str(m.breakSource);
  return {
    importer: str(m.importer),
    color: str(m.color) && /^#[0-9a-f]{6}$/i.test(m.color as string) ? (m.color as string) : null,
    dayLabel: str(m.dayLabel),
    printedDate: str(m.printedDate),
    printedHours: typeof m.printedHours === 'number' ? m.printedHours : null,
    barTimes: span(m.barTimes),
    breakSource:
      source === 'printed' ||
      source === 'barGapAndHours' ||
      source === 'hours' ||
      source === 'barGap'
        ? source
        : null,
    breakGaps: Array.isArray(m.breakGaps)
      ? m.breakGaps.map(span).filter((g): g is { start: string; end: string } => g !== null)
      : [],
    extraLabels: strings(m.extraLabels),
    ignoredLabels: strings(m.ignoredLabels),
  };
}

/** Current issues: fresh blocking checks plus the extraction notes that still apply. */
export function currentIssues(row: ReviewRow): RowIssue[] {
  const notes = row.issues.filter(
    (i) =>
      !STRUCTURAL.has(i.code) &&
      // A chosen employee resolves doubts about the printed name.
      !(
        row.matchedMembershipId &&
        (i.code === 'ambiguousName' || i.code === 'fuzzyName' || i.code === 'missingName')
      ),
  );
  return [...blockingIssues(row), ...notes];
}

export function hasBlockingIssues(row: ReviewRow): boolean {
  return currentIssues(row).some((i) => i.severity === 'error');
}

export interface ReviewSummary {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  imported: number;
  approvedWithErrors: number;
  unmatched: number;
  canConfirm: boolean;
}

/**
 * Confirmation needs no approved row with errors and at least one approved row. The first
 * confirmation also needs a decision on every row (nothing, including an unmatched name, is
 * skipped silently); after that (`completed`) undecided rows can wait.
 */
export function summarize(rows: readonly ReviewRow[], completed = false): ReviewSummary {
  const count = (s: RowStatus) => rows.filter((r) => r.reviewStatus === s).length;
  const approvedWithErrors = rows.filter(
    (r) => r.reviewStatus === 'approved' && hasBlockingIssues(r),
  ).length;
  const summary = {
    total: rows.length,
    pending: count('pending'),
    approved: count('approved'),
    rejected: count('rejected'),
    imported: count('imported'),
    approvedWithErrors,
    unmatched: rows.filter((r) => !r.matchedMembershipId && r.reviewStatus !== 'rejected').length,
  };
  return {
    ...summary,
    canConfirm:
      (completed || summary.pending === 0) && approvedWithErrors === 0 && summary.approved > 0,
  };
}

/** Rows that can be approved in bulk: no blocking issues and still pending. */
export function bulkApprovable(rows: readonly ReviewRow[]): ReviewRow[] {
  return rows.filter((r) => r.reviewStatus === 'pending' && !hasBlockingIssues(r));
}

/** Parses a date typed by a manager: 2026-12-01, 01.12.2026 or 1.12.26. */
export function parseTypedDate(text: string): string | null {
  const t = text.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  let y: number, mo: number, d: number;
  if (m) {
    [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else {
    m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(t);
    if (!m) return null;
    [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (y < 100) y += 2000;
  }
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d)
    return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
