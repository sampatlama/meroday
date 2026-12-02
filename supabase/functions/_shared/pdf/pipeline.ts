import { extractPdfText, needsOcr } from './extract.ts';
import { OcrUnavailableError, type OcrProvider } from './ocr.ts';
import { parseRoster } from '../roster/interpret.ts';
import type { Member, PageText, ParseResult } from '../roster/types.ts';

export interface PipelineResult {
  method: 'text' | 'ocr';
  pageCount: number;
  pages: PageText[];
  parsed: ParseResult;
}

/**
 * PDF → positioned text → (OCR only if the text layer is insufficient) → rows.
 * Pure orchestration, used by the Edge Function and by tests.
 */
export async function runPdfPipeline(
  bytes: Uint8Array,
  options: {
    members: readonly Member[];
    reference: string;
    ocr: OcrProvider | null;
    filename?: string | null;
    ignoredLabels?: readonly string[];
  },
): Promise<PipelineResult> {
  const extracted = await extractPdfText(bytes);
  let pages = extracted.pages;
  let method: 'text' | 'ocr' = 'text';
  if (needsOcr(pages)) {
    if (!options.ocr) throw new OcrUnavailableError();
    const recognized = await options.ocr.recognize(bytes, extracted.pageCount);
    // Pages that were blank in the file stay blank; OCR noise on them is not a roster.
    pages = recognized.map((p) => {
      const original = extracted.pages.find((o) => o.pageNumber === p.pageNumber);
      return original?.kind === 'blank' ? { ...p, items: [], kind: 'blank' as const } : p;
    });
    method = 'ocr';
  }
  const parsed = parseRoster(pages, {
    members: options.members,
    reference: options.reference,
    filename: options.filename,
    ignoredLabels: options.ignoredLabels,
  });
  return { method, pageCount: extracted.pageCount, pages, parsed };
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
