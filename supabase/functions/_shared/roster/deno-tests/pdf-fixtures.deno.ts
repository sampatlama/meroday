/**
 * End-to-end parsing of the anonymised PDF fixtures (tests/fixtures/pdf) with the real
 * extractor (unpdf) and the same pipeline the Edge Function runs, in Deno (the Edge
 * Runtime's language runtime). Run with `npm run test:pdf`.
 */
import { readFileSync } from 'node:fs';

import { describe, expect, it } from './deno-expect.ts';

import { extractPdfText, needsOcr, PdfError, validatePdfBytes } from '../../pdf/extract.ts';
import { OcrUnavailableError, type OcrProvider } from '../../pdf/ocr.ts';
import { runPdfPipeline } from '../../pdf/pipeline.ts';
import type { ExtractedRow, PageText } from '../types.ts';

const FIXTURES = new URL('../../../../../tests/fixtures/pdf/', import.meta.url);
const pdf = (name: string) => new Uint8Array(readFileSync(new URL(name, FIXTURES)));

const members = [
  { membershipId: 'anna', name: 'Anna Huber' },
  { membershipId: 'hofer', name: 'Anna Hofer' },
  { membershipId: 'lukas', name: 'Lukas Wimmer' },
  { membershipId: 'sophie', name: 'Sophie Mayr' },
  { membershipId: 'max', name: 'Maximilian Oberhauser-Kleinschmidt' },
  { membershipId: 'elif', name: 'Elif Yılmaz' },
  { membershipId: 'jonas', name: 'Jonas Steiner' },
  { membershipId: 'thomas', name: 'Thomas Berger' },
  { membershipId: 'tobias', name: 'Tobias Berger' },
];
const REFERENCE = '2026-11-25';

const run = (name: string, ocr: OcrProvider | null = null) =>
  runPdfPipeline(pdf(name), { members, reference: REFERENCE, ocr });

const summary = (rows: ExtractedRow[]) =>
  rows.map((r) => [
    r.matchedMembershipId ?? r.extractedName,
    r.shiftDate,
    r.startTime,
    r.endTime,
    r.breakMinutes,
  ]);
const codes = (row: ExtractedRow) => row.issues.map((i) => i.code);

describe('1. text-based PDF', () => {
  it('extracts every shift deterministically without OCR', async () => {
    const result = await run('01-text-grid.pdf');
    expect(result.method).toBe('text');
    expect(result.parsed.layout).toBe('grid');
    expect(result.parsed.weekStart).toBe('2026-11-30');
    expect(summary(result.parsed.rows)).toEqual([
      ['anna', '2026-11-30', '08:00', '16:30', 30],
      ['anna', '2026-12-01', '08:00', '16:30', 30],
      ['anna', '2026-12-03', '14:00', '22:00', 30],
      ['anna', '2026-12-04', '14:00', '22:00', 30],
      ['lukas', '2026-11-30', '06:00', '14:30', 30],
      ['lukas', '2026-12-02', '06:00', '14:30', 30],
      ['lukas', '2026-12-04', '06:00', '14:30', 30],
      ['lukas', '2026-12-05', '10:00', '18:30', 30],
    ]);
    expect(result.parsed.rows.every((r) => r.confidence >= 0.85)).toBe(true);
  });

  it('is stable: the same file always gives the same rows', async () => {
    const a = await run('01-text-grid.pdf');
    const b = await run('01-text-grid.pdf');
    expect(b.parsed).toEqual(a.parsed);
  });
});

describe('2. scanned PDF', () => {
  it('has no usable text layer, so OCR is required', async () => {
    const { pages } = await extractPdfText(pdf('02-scanned.pdf'));
    expect(needsOcr(pages)).toBe(true);
    await expect(run('02-scanned.pdf')).rejects.toBeInstanceOf(OcrUnavailableError);
  });

  it('parses OCR output with the same pipeline and keeps the OCR confidence', async () => {
    // Simulated OCR provider: returns the words visible in the scanned image with positions,
    // as a real provider would. (Real provider calls need server credentials; see docs.)
    const words = (y: number, cells: [number, string][], confidence = 0.92): PageText['items'] =>
      cells.flatMap(([x, text]) => {
        let cx = x;
        return text.split(' ').map((w) => {
          const item = { str: w, x: cx, y, width: w.length * 5, height: 9, confidence };
          cx += w.length * 5 + 3;
          return item;
        });
      });
    const ocr: OcrProvider = {
      name: 'fake',
      recognize: async () => [
        {
          pageNumber: 1,
          width: 842,
          height: 595,
          source: 'ocr',
          items: [
            ...words(545, [[36, 'Dienstplan KW 49 / 2026']]),
            ...words(500, [
              [40, 'Mitarbeiter:in'],
              [190, 'Mo 30.11.'],
              [278, 'Di 01.12.'],
              [366, 'Mi 02.12.'],
              [454, 'Do 03.12.'],
              [542, 'Fr 04.12.'],
              [630, 'Sa 05.12.'],
              [718, 'So 06.12.'],
            ]),
            ...words(472, [
              [40, 'Sophie Mayr'],
              [190, '16:00-23:00 P30'],
              [278, 'frei'],
              [366, '16:00-23:00 P30'],
              [454, 'frei'],
              [542, '16:00-23:00'],
              [630, 'frei'],
              [718, 'frei'],
            ]),
            ...words(
              444,
              [
                [40, 'Jonas Steiner'],
                [190, '07:00-15:00 P30'],
                [278, '07:00-15:00 P30'],
                [366, 'frei'],
                [454, 'frei'],
                [542, '07:00-15:00 P30'],
                [630, 'frei'],
                [718, 'frei'],
              ],
              0.7,
            ),
          ],
        },
      ],
    };
    const result = await run('02-scanned.pdf', ocr);
    expect(result.method).toBe('ocr');
    expect(summary(result.parsed.rows)).toEqual([
      ['sophie', '2026-11-30', '16:00', '23:00', 30],
      ['sophie', '2026-12-02', '16:00', '23:00', 30],
      ['sophie', '2026-12-04', '16:00', '23:00', null],
      ['jonas', '2026-11-30', '07:00', '15:00', 30],
      ['jonas', '2026-12-01', '07:00', '15:00', 30],
      ['jonas', '2026-12-04', '07:00', '15:00', 30],
    ]);
    const jonas = result.parsed.rows.find((r) => r.matchedMembershipId === 'jonas')!;
    expect(jonas.confidence).toBeLessThanOrEqual(0.7);
    expect(codes(jonas)).toEqual(expect.arrayContaining(['ocrSource', 'lowConfidence']));
    expect(codes(result.parsed.rows[2]!)).toContain('missingBreak');
  });
});

describe('3. table with merged cells', () => {
  it('handles a merged title, weekday-only header, split shifts, multi-line cells and merged days', async () => {
    const result = await run('03-merged-cells.pdf');
    expect(result.parsed.weekStart).toBe('2026-11-30');
    expect(summary(result.parsed.rows)).toEqual([
      ['anna', '2026-11-30', '08:00', '12:00', null],
      ['anna', '2026-12-01', '08:00', '16:30', 30], // "P 30" written in the row below
      ['anna', '2026-11-30', '17:00', '21:00', null], // second line of the merged name cell
      ['elif', '2026-12-01', '09:00', '17:30', 30],
      ['elif', '2026-12-02', '09:00', '17:30', 30],
      ['elif', '2026-12-04', '10:00', '14:00', null], // one cell merged across Fr + Sa
      ['elif', '2026-12-05', '10:00', '14:00', null],
    ]);
    const merged = result.parsed.rows.filter((r) => codes(r).includes('mergedCell'));
    expect(merged).toHaveLength(2);
    expect(result.parsed.rows.every((r) => codes(r).includes('dateInferred'))).toBe(true);
  });
});

describe('4. multiple employees', () => {
  it('reads six employees over two pages with "Lastname, Firstname" names', async () => {
    const result = await run('04-multiple-employees.pdf');
    const perPerson = new Map<string, number>();
    for (const r of result.parsed.rows) {
      const key = r.matchedMembershipId ?? `?${r.extractedName}`;
      perPerson.set(key, (perPerson.get(key) ?? 0) + 1);
    }
    expect(Object.fromEntries(perPerson)).toEqual({
      anna: 3,
      lukas: 3,
      sophie: 3,
      max: 3,
      elif: 3,
      jonas: 2,
    });
    expect(result.parsed.rows.some((r) => r.page === 2)).toBe(true);
    // The "Summe" totals row is not mistaken for an employee.
    expect(result.parsed.rows.every((r) => r.extractedName !== 'Summe')).toBe(true);
  });
});

describe('5. different date formats', () => {
  it('recognises each format and flags inferred years and wrong weekdays', async () => {
    const result = await run('05-date-formats.pdf');
    expect(result.parsed.layout).toBe('list');
    expect(summary(result.parsed.rows)).toEqual([
      ['anna', '2026-11-30', '08:00', '16:30', 30],
      ['anna', '2026-12-01', '08:00', '16:30', 30],
      ['lukas', '2026-12-02', '06:00', '14:30', 30],
      ['lukas', '2026-12-03', '06:00', '14:30', 30],
      ['sophie', '2026-12-04', '16:00', '23:00', 30],
      ['sophie', '2026-12-05', '16:00', '23:00', 30],
      ['jonas', '2026-12-06', '10:00', '16:00', 0],
      ['jonas', '2026-12-02', '07:00', '15:00', 30],
    ]);
    expect(codes(result.parsed.rows[6]!)).toContain('dateInferred'); // "So 6.12." has no year
    expect(codes(result.parsed.rows[7]!)).toContain('weekdayMismatch'); // 02.12.2026 is a Wednesday
  });
});

describe('6. overnight shifts', () => {
  it('keeps end times on the next day and reads all break notations', async () => {
    const result = await run('06-overnight.pdf');
    expect(summary(result.parsed.rows)).toEqual([
      ['jonas', '2026-11-30', '22:00', '06:00', 30],
      ['jonas', '2026-12-01', '22:00', '06:00', 30],
      ['jonas', '2026-12-04', '23:30', '07:30', 30],
      ['sophie', '2026-12-02', '20:00', '04:00', null],
      ['sophie', '2026-12-03', '20:00', '04:00', 30],
      ['sophie', '2026-12-05', '22:00', '06:00', null],
    ]);
    expect(result.parsed.rows.every((r) => codes(r).includes('overnight'))).toBe(true);
    expect(result.parsed.rows[4]).toMatchObject({ breakStart: '02:00', breakEnd: '02:30' });
    // "20-4" has no minutes: less certain.
    expect(result.parsed.rows[3]!.confidence).toBeLessThan(result.parsed.rows[4]!.confidence);
  });
});

describe('7. missing break information', () => {
  it('warns only where a break would be required and none is given', async () => {
    const result = await run('07-missing-breaks.pdf');
    expect(summary(result.parsed.rows)).toEqual([
      ['anna', '2026-11-30', '08:00', '16:30', null],
      ['anna', '2026-12-01', '08:00', '12:00', null],
      ['anna', '2026-12-02', '07:00', '17:00', null],
      ['lukas', '2026-12-03', '06:00', '14:30', null],
      ['lukas', '2026-12-04', '06:00', '14:30', 30],
    ]);
    const missing = result.parsed.rows.map((r) => codes(r).includes('missingBreak'));
    expect(missing).toEqual([true, false, true, true, false]);
  });
});

describe('8. ambiguous employee names', () => {
  it('never guesses: ambiguous and unknown names stay unmatched with candidates', async () => {
    const result = await run('08-ambiguous-names.pdf');
    const byName: Record<string, ExtractedRow> = Object.fromEntries(
      result.parsed.rows.map((r) => [r.extractedName ?? '', r]),
    );

    expect(byName['T. Berger']).toMatchObject({ matchedMembershipId: null });
    expect(codes(byName['T. Berger']!)).toEqual(
      expect.arrayContaining(['unmatchedEmployee', 'ambiguousName']),
    );
    expect(byName['T. Berger']!.candidates.map((c) => c.membershipId).sort()).toEqual([
      'thomas',
      'tobias',
    ]);

    expect(byName['Anna H.']).toMatchObject({ matchedMembershipId: null });
    expect(byName['Huber, Anna']).toMatchObject({ matchedMembershipId: 'anna' });
    expect(byName['Sophie Mair']).toMatchObject({ matchedMembershipId: 'sophie' });
    expect(codes(byName['Sophie Mair']!)).toContain('fuzzyName');

    expect(byName['Karl Neumann']).toMatchObject({ matchedMembershipId: null });
    expect(codes(byName['Karl Neumann']!)).toContain('unmatchedEmployee');
    // Nothing is dropped: all five people produce a row.
    expect(result.parsed.rows).toHaveLength(5);
  });
});

describe('file validation', () => {
  it('rejects non-PDF and empty files', () => {
    expect(() => validatePdfBytes(new TextEncoder().encode('hello'))).toThrow(PdfError);
    expect(() => validatePdfBytes(new Uint8Array())).toThrow(PdfError);
  });

  it('rejects broken PDFs', async () => {
    const broken = new TextEncoder().encode('%PDF-1.7\nnot really a pdf');
    await expect(extractPdfText(broken)).rejects.toMatchObject({ code: 'unreadable' });
  });
});
