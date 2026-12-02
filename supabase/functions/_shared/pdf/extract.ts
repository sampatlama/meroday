import { definePDFJSModule, getDocumentProxy } from 'unpdf';
import * as pdfjs from 'unpdf/pdfjs';

import type { FilledRect, PageKind, PageText, TextItem } from '../roster/types.ts';

/**
 * Deterministic text extraction with unpdf (a serverless build of Mozilla pdf.js, verified
 * in the Supabase Edge Runtime and in Node). Returns every text item with its position.
 */

// Provide pdf.js statically instead of unpdf's lazy dynamic import: identical behaviour in
// the Edge Runtime, and it also works in Jest (no dynamic import support there).
let pdfjsConfigured = false;
async function ensurePdfjs(): Promise<void> {
  if (pdfjsConfigured) return;
  await definePDFJSModule(() => Promise.resolve(pdfjs));
  pdfjsConfigured = true;
}

export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const MAX_PAGES = 10;

export class PdfError extends Error {
  constructor(
    public readonly code:
      'not_pdf' | 'too_large' | 'empty' | 'encrypted' | 'unreadable' | 'too_many_pages',
    message: string,
  ) {
    super(message);
    this.name = 'PdfError';
  }
}

/** Never trust the client: check size and the %PDF- signature on the server too. */
export function validatePdfBytes(bytes: Uint8Array): void {
  if (bytes.byteLength === 0) throw new PdfError('empty', 'The file is empty.');
  if (bytes.byteLength > MAX_PDF_BYTES)
    throw new PdfError('too_large', 'The file is larger than 20 MB.');
  const head = new TextDecoder().decode(bytes.subarray(0, 1024));
  if (!head.includes('%PDF-')) throw new PdfError('not_pdf', 'The file is not a PDF.');
}

export async function extractPdfText(
  bytes: Uint8Array,
): Promise<{ pageCount: number; pages: PageText[] }> {
  validatePdfBytes(bytes);
  // pdf.js may detach the buffer; work on a copy.
  await ensurePdfjs();
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes));
  } catch (error) {
    const name = (error as { name?: string }).name ?? '';
    if (name === 'PasswordException')
      throw new PdfError('encrypted', 'The PDF is password protected.');
    throw new PdfError('unreadable', 'The PDF could not be read.');
  }
  if (pdf.numPages > MAX_PAGES) {
    throw new PdfError('too_many_pages', `The PDF has more than ${MAX_PAGES} pages.`);
  }

  const pages: PageText[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items: TextItem[] = [];
    for (const raw of content.items) {
      if (!('str' in raw)) continue;
      const t = raw.transform as number[];
      items.push({
        str: raw.str,
        x: t[4]!,
        y: t[5]!,
        width: raw.width,
        height: raw.height || Math.abs(t[3]!),
        confidence: 1,
      });
    }
    const graphics = await readGraphics(page);
    pages.push({
      pageNumber: n,
      width: viewport.width,
      height: viewport.height,
      items,
      source: 'text',
      shapes: graphics.shapes,
      imageCount: graphics.imageCount,
      kind: classifyPage(items, graphics.imageCount),
    });
  }
  return { pageCount: pdf.numPages, pages };
}

// ---------------------------------------------------------------------------
// Graphics: filled rectangles (shift bars) and images (scans)

const OPS = pdfjs.OPS as Record<string, number>;
const FILL_OPS = new Set(
  ['fill', 'eoFill', 'fillStroke', 'eoFillStroke', 'closeFillStroke', 'closeEOFillStroke'].map(
    (k) => OPS[k]!,
  ),
);
const IMAGE_OPS = new Set(
  ['paintImageXObject', 'paintInlineImageXObject', 'paintImageMaskXObject'].map((k) => OPS[k]!),
);
// Path drawing codes inside constructPath (pdf.js DrawOPS).
const MOVE_TO = 0;
const LINE_TO = 1;
const CLOSE = 4;

type Matrix = [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m: Matrix, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

const hex = (v: number) =>
  Math.max(0, Math.min(255, Math.round(v)))
    .toString(16)
    .padStart(2, '0');

/** Axis-aligned rectangle from a path made only of straight lines, or null. */
function rectFromPath(data: ArrayLike<number>): [number, number, number, number] | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < data.length;) {
    const op = data[i]!;
    if (op === MOVE_TO || op === LINE_TO) {
      xs.push(data[i + 1]!);
      ys.push(data[i + 2]!);
      i += 3;
    } else if (op === CLOSE) {
      i += 1;
    } else {
      return null; // curves: not a bar
    }
  }
  if (xs.length < 4 || xs.length > 5) return null;
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  // Every corner must lie on the bounding box (no diagonals).
  const onBox = xs.every(
    (x, i) =>
      (Math.abs(x - x0) < 0.01 || Math.abs(x - x1) < 0.01) &&
      (Math.abs(ys[i]! - y0) < 0.01 || Math.abs(ys[i]! - y1) < 0.01),
  );
  return onBox ? [x0, y0, x1, y1] : null;
}

interface PdfPage {
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[][] }>;
}

/**
 * Walks the page's drawing operators and keeps filled, axis-aligned rectangles with their
 * fill colour. Rosters exported from spreadsheets draw every coloured cell this way.
 */
export async function readGraphics(
  page: PdfPage,
): Promise<{ shapes: FilledRect[]; imageCount: number }> {
  const list = await page.getOperatorList();
  const shapes: FilledRect[] = [];
  let imageCount = 0;
  let ctm: Matrix = IDENTITY;
  let fill = '#000000';
  const stack: { ctm: Matrix; fill: string }[] = [];

  for (let k = 0; k < list.fnArray.length; k++) {
    const fn = list.fnArray[k]!;
    const args = list.argsArray[k] as unknown[] | null;
    if (fn === OPS.save) stack.push({ ctm, fill });
    else if (fn === OPS.restore) ({ ctm, fill } = stack.pop() ?? { ctm: IDENTITY, fill });
    else if (fn === OPS.transform && args) ctm = multiply(ctm, args as Matrix);
    else if (fn === OPS.setFillRGBColor && args) {
      const v = args[0];
      fill =
        typeof v === 'string'
          ? v.toLowerCase()
          : `#${hex(Number(args[0]))}${hex(Number(args[1]))}${hex(Number(args[2]))}`;
    } else if (IMAGE_OPS.has(fn)) imageCount++;
    else if (fn === OPS.constructPath && args) {
      const paint = args[0] as number;
      if (!FILL_OPS.has(paint)) continue;
      const paths = (args[1] as ArrayLike<number>[] | null) ?? [];
      for (const path of paths) {
        if (!path) continue;
        const r = rectFromPath(path);
        if (!r) continue;
        const [ax, ay] = apply(ctm, r[0], r[1]);
        const [bx, by] = apply(ctm, r[2], r[3]);
        const rect: FilledRect = {
          x0: Math.min(ax, bx),
          y0: Math.min(ay, by),
          x1: Math.max(ax, bx),
          y1: Math.max(ay, by),
          color: fill,
        };
        if (rect.x1 - rect.x0 > 0.5 && rect.y1 - rect.y0 > 0.5) shapes.push(rect);
      }
    }
  }
  return { shapes, imageCount };
}

const printable = (items: readonly TextItem[]) =>
  items.reduce((sum, i) => sum + i.str.replace(/\s/g, '').length, 0);

/** text: usable text layer · scanned: images without usable text · blank: neither. */
export function classifyPage(items: readonly TextItem[], imageCount: number): PageKind {
  const chars = printable(items);
  if (chars >= 40 && TIME_HINT.test(items.map((i) => i.str).join(' '))) return 'text';
  if (imageCount > 0) return 'scanned';
  return chars === 0 ? 'blank' : 'text';
}

const TIME_HINT = /\d{1,2}[:.]\d{2}|\d{1,2}\s*(?:-|–|bis)\s*\d{1,2}/;

/**
 * Decides whether OCR is needed. Pages are judged one by one: blank pages are ignored, and
 * OCR is needed when any page is a scan or the text layer as a whole is unusable (fewer than
 * 40 printable characters or nothing time-like).
 */
export function needsOcr(pages: readonly PageText[]): boolean {
  const content = pages.filter((p) => (p.kind ?? 'text') !== 'blank');
  if (content.some((p) => p.kind === 'scanned')) return true;
  const text = content.flatMap((p) => p.items.map((i) => i.str)).join(' ');
  const chars = text.replace(/\s/g, '').length;
  return chars < 40 || !TIME_HINT.test(text);
}
