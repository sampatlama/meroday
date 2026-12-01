import type { PageText, TextItem } from '../roster/types.ts';

/**
 * OCR fallback for scanned PDFs. Providers run ONLY on the server; their credentials
 * come from Edge Function secrets and are never sent to the app.
 */
export interface OcrProvider {
  readonly name: string;
  recognize(pdf: Uint8Array, pageCount: number): Promise<PageText[]>;
}

export class OcrUnavailableError extends Error {
  constructor() {
    super('This PDF has no readable text and no OCR provider is configured.');
    this.name = 'OcrUnavailableError';
  }
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

interface VisionVertex {
  x?: number;
  y?: number;
}
interface VisionWord {
  confidence?: number;
  boundingBox?: { normalizedVertices?: VisionVertex[]; vertices?: VisionVertex[] };
  symbols?: { text?: string }[];
}
interface VisionPage {
  width?: number;
  height?: number;
  blocks?: { paragraphs?: { words?: VisionWord[] }[] }[];
}

/**
 * Google Cloud Vision `files:annotate` (synchronous, up to 5 pages per request),
 * on the EU endpoint by default so documents are processed in the EU.
 */
export class GoogleVisionOcr implements OcrProvider {
  readonly name = 'google-vision';

  constructor(
    private readonly apiKey: string,
    private readonly endpoint = 'https://eu-vision.googleapis.com/v1/files:annotate',
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async recognize(pdf: Uint8Array, pageCount: number): Promise<PageText[]> {
    const result: PageText[] = [];
    for (let first = 1; first <= pageCount; first += 5) {
      const pages = Array.from({ length: Math.min(5, pageCount - first + 1) }, (_, i) => first + i);
      const response = await this.fetchImpl(
        `${this.endpoint}?key=${encodeURIComponent(this.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: [
              {
                inputConfig: { content: toBase64(pdf), mimeType: 'application/pdf' },
                features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
                imageContext: { languageHints: ['de', 'en'] },
                pages,
              },
            ],
          }),
        },
      );
      if (!response.ok) throw new Error(`OCR request failed with status ${response.status}`);
      const json = (await response.json()) as {
        responses?: {
          responses?: {
            fullTextAnnotation?: { pages?: VisionPage[] };
            error?: { message?: string };
          }[];
        }[];
      };
      const pageResponses = json.responses?.[0]?.responses ?? [];
      pageResponses.forEach((pr, i) => {
        if (pr.error) throw new Error(`OCR failed: ${pr.error.message ?? 'unknown error'}`);
        const page = pr.fullTextAnnotation?.pages?.[0];
        result.push(visionPageToText(page, pages[i]!));
      });
    }
    return result;
  }
}

/** Converts Vision words (normalised, top-left origin) to PDF-style items (bottom-left origin). */
export function visionPageToText(page: VisionPage | undefined, pageNumber: number): PageText {
  // Work in a virtual A4-landscape-sized coordinate space; only relative positions matter.
  const width = 842;
  const height = 595;
  const items: TextItem[] = [];
  for (const block of page?.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const word of paragraph.words ?? []) {
        const text = (word.symbols ?? []).map((s) => s.text ?? '').join('');
        const vertices = word.boundingBox?.normalizedVertices ?? [];
        if (!text || vertices.length === 0) continue;
        const xs = vertices.map((v) => v.x ?? 0);
        const ys = vertices.map((v) => v.y ?? 0);
        const minX = Math.min(...xs) * width;
        const maxX = Math.max(...xs) * width;
        const minY = Math.min(...ys) * height;
        const maxY = Math.max(...ys) * height;
        items.push({
          str: text,
          x: minX,
          y: height - maxY,
          width: Math.max(1, maxX - minX),
          height: Math.max(1, maxY - minY),
          confidence: word.confidence ?? 0.8,
        });
      }
    }
  }
  return { pageNumber, width, height, items, source: 'ocr' };
}

/** Picks the provider from server-side configuration (Edge Function secrets). */
export function ocrProviderFromEnv(env: (key: string) => string | undefined): OcrProvider | null {
  const provider = env('OCR_PROVIDER');
  if (provider === 'google-vision') {
    const key = env('GOOGLE_VISION_API_KEY');
    if (!key) return null;
    return new GoogleVisionOcr(key, env('GOOGLE_VISION_ENDPOINT') || undefined);
  }
  return null;
}
