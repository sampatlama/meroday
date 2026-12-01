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

export interface PageText {
  pageNumber: number;
  width: number;
  height: number;
  items: TextItem[];
  source: 'text' | 'ocr';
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
}

export interface MatchCandidate {
  membershipId: string;
  name: string;
  score: number;
}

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
}

export interface ParseResult {
  layout: 'grid' | 'list' | 'unknown';
  weekStart: string | null;
  rows: ExtractedRow[];
  /** Document-level notes, e.g. no shifts found. */
  issues: RowIssue[];
}
