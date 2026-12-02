/**
 * Types shared by the roster parser. This folder is dependency-free TypeScript so it runs
 * unchanged in the Supabase Edge Runtime (Deno) and in Jest (Node).
 */

/** A piece of text with its position on the page (PDF points, origin bottom-left). */
export interface TextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** 0–1. Always 1 for embedded PDF text; OCR engines report their own confidence. */
  confidence?: number;
}

/** A filled, axis-aligned rectangle drawn on the page (PDF points, origin bottom-left). */
export interface FilledRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** Fill colour as #rrggbb, exactly as drawn. Kept as metadata, never interpreted. */
  color: string;
}

/**
 * What a page holds: a usable text layer, a scan (images, no usable text) or nothing.
 * Decided per page, so a blank page never forces OCR for the whole document.
 */
export type PageKind = 'text' | 'scanned' | 'blank';

export interface PageText {
  pageNumber: number;
  width: number;
  height: number;
  items: TextItem[];
  source: 'text' | 'ocr';
  /** Filled rectangles (shift bars in timeline rosters). Empty for OCR pages. */
  shapes?: FilledRect[];
  /** Number of images painted on the page (a scan is typically one large image). */
  imageCount?: number;
  kind?: PageKind;
}

/** A horizontal run of text items that belong together (a table cell or phrase). */
export interface Cell {
  text: string;
  x0: number;
  x1: number;
  confidence: number;
}

export interface Line {
  page: number;
  y: number;
  /** Typical text height on the page (for spacing decisions). */
  height: number;
  cells: Cell[];
  text: string;
}

export type IssueSeverity = 'error' | 'warning' | 'info';

export interface RowIssue {
  code: string;
  severity: IssueSeverity;
}

export interface Member {
  membershipId: string;
  name: string;
  /** Names this person goes by in printed rosters ("Sam"), confirmed by a manager. */
  aliases?: readonly string[];
}

export interface MatchCandidate {
  membershipId: string;
  name: string;
  score: number;
}

/**
 * Extra facts about how a row was read (bar colour, bar position, printed hours, …).
 * Stored as-is for the reviewer; the same shape is used by PDF, Excel and CSV imports.
 */
export type RowMetadata = Record<string, unknown>;

/**
 * The single normalised shift structure every importer (PDF, Excel, CSV) produces and the
 * review table stores.
 */
export interface ExtractedRow {
  rowIndex: number;
  page: number;
  sourceText: string;
  extractedName: string | null;
  matchedMembershipId: string | null;
  candidates: MatchCandidate[];
  /** YYYY-MM-DD (local business date). */
  shiftDate: string | null;
  /** HH:MM local time. */
  startTime: string | null;
  endTime: string | null;
  breakMinutes: number | null;
  breakStart: string | null;
  breakEnd: string | null;
  confidence: number;
  issues: RowIssue[];
  metadata: RowMetadata;
}

export interface ParseResult {
  layout: 'grid' | 'list' | 'timeline' | 'unknown';
  weekStart: string | null;
  rows: ExtractedRow[];
  /** Document-level notes, e.g. no shifts found. */
  issues: RowIssue[];
  /** Document-level facts (opening hours, staff legend, skipped pages, notes). */
  document?: Record<string, unknown>;
}
