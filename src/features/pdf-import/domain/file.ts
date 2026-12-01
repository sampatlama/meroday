/** Client-side checks before upload. The server repeats all of them. */
export const MAX_PDF_BYTES = 20 * 1024 * 1024;

export type FileProblem = 'empty' | 'tooLarge' | 'notPdf';

export function checkPdfFile(file: {
  name: string;
  size: number;
  mimeType?: string | null;
  head: Uint8Array;
}): FileProblem | null {
  if (file.size === 0 || file.head.length === 0) return 'empty';
  if (file.size > MAX_PDF_BYTES) return 'tooLarge';
  const signature = String.fromCharCode(...file.head.subarray(0, 5));
  const looksPdf = /\.pdf$/i.test(file.name) || file.mimeType === 'application/pdf';
  if (!looksPdf || signature !== '%PDF-') return 'notPdf';
  return null;
}

/** Storage object name: <business>/<location>/<random>.pdf (required by storage policies). */
export function storagePath(businessId: string, locationId: string, randomId: string): string {
  return `${businessId}/${locationId}/${randomId}.pdf`;
}
