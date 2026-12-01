import { definePDFJSModule, getDocumentProxy } from 'unpdf';
import * as pdfjs from 'unpdf/pdfjs';

import type { PageText } from '../roster/types.ts';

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
    const items = [];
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
    pages.push({
      pageNumber: n,
      width: viewport.width,
      height: viewport.height,
      items,
      source: 'text',
    });
  }
  return { pageCount: pdf.numPages, pages };
}

const TIME_HINT = /\d{1,2}[:.]\d{2}|\d{1,2}\s*(?:-|–|bis)\s*\d{1,2}/;

/**
 * Decides whether the embedded text is good enough. Scanned PDFs usually have no text
 * layer at all; some have only a header or garbage. OCR is used only when needed.
 */
export function needsOcr(pages: readonly PageText[]): boolean {
  const text = pages.flatMap((p) => p.items.map((i) => i.str)).join(' ');
  const printable = text.replace(/\s/g, '').length;
  return printable < 40 || !TIME_HINT.test(text);
}
