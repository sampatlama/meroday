import { toQR } from 'toqr';

/**
 * QR code geometry for invitation links. Encoding is done by `toqr` (pure JS, no native
 * module); this file turns its module matrix into runs and SVG for rendering and export.
 */
export interface QrMatrix {
  size: number;
  /** Row-major, true = dark module. */
  dark: (x: number, y: number) => boolean;
}

export function encodeQr(text: string): QrMatrix {
  const modules = toQR(text);
  const size = Math.round(Math.sqrt(modules.length));
  if (size * size !== modules.length || size === 0) throw new Error('Unexpected QR output');
  return { size, dark: (x, y) => modules[y * size + x] === 1 };
}

/** Horizontal runs of dark modules, so renderers draw a few rectangles per row. */
export interface QrRun {
  y: number;
  x: number;
  length: number;
}

export function qrRuns(matrix: QrMatrix): QrRun[] {
  const runs: QrRun[] = [];
  for (let y = 0; y < matrix.size; y += 1) {
    let start = -1;
    for (let x = 0; x <= matrix.size; x += 1) {
      const isDark = x < matrix.size && matrix.dark(x, y);
      if (isDark && start < 0) start = x;
      if (!isDark && start >= 0) {
        runs.push({ y, x: start, length: x - start });
        start = -1;
      }
    }
  }
  return runs;
}

/** The recommended light border around a QR code, in modules. */
export const QR_QUIET_ZONE = 4;

/** Standalone SVG document (black on white, quiet zone included) for download and print. */
export function qrSvg(
  matrix: QrMatrix,
  options: { moduleSize?: number; title?: string } = {},
): string {
  const moduleSize = options.moduleSize ?? 8;
  const total = matrix.size + QR_QUIET_ZONE * 2;
  const px = total * moduleSize;
  const path = qrRuns(matrix)
    .map((r) => `M${r.x + QR_QUIET_ZONE} ${r.y + QR_QUIET_ZONE}h${r.length}v1h-${r.length}z`)
    .join('');
  const title = options.title ? `<title>${escapeXml(options.title)}</title>` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" ` +
    `viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">${title}` +
    `<rect width="${total}" height="${total}" fill="#ffffff"/>` +
    `<path d="${path}" fill="#000000"/></svg>`
  );
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
