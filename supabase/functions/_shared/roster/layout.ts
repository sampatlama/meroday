import type { Cell, Line, PageText, TextItem } from './types.ts';

/**
 * Rebuilds lines and cells from positioned text. PDFs have no notion of a table: a
 * roster is just text placed at coordinates, so rows are items with (almost) the same
 * baseline and cells are runs of items separated by a clear horizontal gap.
 */

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
};

/** Groups items into lines (top to bottom), then items into cells (left to right). */
export function groupLines(page: PageText): Line[] {
  const items = page.items.filter((i) => i.str.trim().length > 0);
  if (items.length === 0) return [];
  const typicalHeight = median(items.map((i) => i.height).filter((h) => h > 0)) || 10;
  const yTolerance = typicalHeight * 0.45;

  // Top to bottom (PDF y grows upwards).
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: TextItem[][] = [];
  for (const item of sorted) {
    const row = rows.find((r) => Math.abs(r[0]!.y - item.y) <= yTolerance);
    if (row) row.push(item);
    else rows.push([item]);
  }

  return rows.map((row) => {
    const ordered = row.sort((a, b) => a.x - b.x);
    const cells: Cell[] = [];
    const charWidth = (i: TextItem) => (i.str.length > 0 ? i.width / i.str.length : i.height * 0.5);
    for (const item of ordered) {
      const last = cells[cells.length - 1];
      const gap = last ? item.x - last.x1 : Infinity;
      // A gap wider than ~2 characters starts a new cell.
      if (last && gap <= Math.max(charWidth(item) * 2.2, typicalHeight * 0.9)) {
        last.text = `${last.text}${gap > charWidth(item) * 0.25 ? ' ' : ''}${item.str}`.replace(
          /\s+/g,
          ' ',
        );
        last.x1 = Math.max(last.x1, item.x + item.width);
        last.confidence = Math.min(last.confidence, item.confidence ?? 1);
      } else {
        cells.push({
          text: item.str.trim(),
          x0: item.x,
          x1: item.x + item.width,
          confidence: item.confidence ?? 1,
        });
      }
    }
    for (const c of cells) c.text = c.text.trim();
    return {
      page: page.pageNumber,
      y: median(row.map((i) => i.y)),
      height: typicalHeight,
      cells: cells.filter((c) => c.text.length > 0),
      text: cells.map((c) => c.text).join(' | '),
    };
  });
}

/** Total printable characters (used to decide whether OCR is needed). */
export function printableCharacters(pages: readonly PageText[]): number {
  return pages.reduce(
    (sum, p) => sum + p.items.reduce((s, i) => s + i.str.replace(/\s/g, '').length, 0),
    0,
  );
}

/** Horizontal overlap of two ranges as a fraction of the first. */
export function overlapRatio(a0: number, a1: number, b0: number, b1: number): number {
  const overlap = Math.min(a1, b1) - Math.max(a0, b0);
  const width = Math.max(1e-6, a1 - a0);
  return Math.max(0, overlap) / width;
}
