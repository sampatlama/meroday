/**
 * Timeline ("Balkenplan") rosters through the real extractor and pipeline (Deno).
 *
 *  - 09/10: anonymised fixtures that copy a real spreadsheet export (uneven columns, bars with
 *    gaps, "P:", paid hours, opening-hours box, cell borders, staff list, blank last page).
 *  - private/: the real weekly plans of a branch. They contain real names, so they are NOT in
 *    git (see tests/fixtures/pdf/private/README.md); their tests run only when present.
 *
 * Run with `npm run test:pdf`.
 */
import { existsSync, readFileSync } from 'node:fs';

import { describe, expect, it } from './deno-expect.ts';
import { extractPdfText } from '../../pdf/extract.ts';
import { runPdfPipeline } from '../../pdf/pipeline.ts';
import { buildScale, parseTimeline, weekFromFilename } from '../timeline.ts';
import type { ExtractedRow, Member } from '../types.ts';

const FIXTURES = new URL('../../../../../tests/fixtures/pdf/', import.meta.url);
const pdf = (name: string) => new Uint8Array(readFileSync(new URL(name, FIXTURES)));

const members: Member[] = [
  { membershipId: 'lena', name: 'Lena Hofbauer' },
  { membershipId: 'tomas', name: 'Tomas Kral' },
  { membershipId: 'mira', name: 'Mira Sommer' },
  { membershipId: 'samuel', name: 'Samuel Berg', aliases: ['Sam'] },
  { membershipId: 'jonas', name: 'Jonas Weiss' },
  // A visiting manager who is a member but never works shifts in this branch.
  { membershipId: 'chef', name: 'Gast Chef' },
];

const run = (file: string, filename: string, ignoredLabels: string[] = []) =>
  runPdfPipeline(pdf(file), {
    members,
    reference: '2026-11-01',
    ocr: null,
    filename,
    ignoredLabels,
  });

const shift = (r: ExtractedRow) => [
  r.matchedMembershipId ?? `?${r.extractedName}`,
  r.shiftDate,
  r.startTime,
  r.endTime,
  r.breakMinutes,
  r.breakStart,
];
const codes = (r: ExtractedRow) => r.issues.map((i) => i.code);

describe('a break printed as a bare time range', () => {
  const text = (str: string, x: number, y: number) => ({ str, x, y, width: 10, height: 6 });
  // Two day axes with one bar below the first: 12:00–20:30, break text before the shift time.
  const axis = (y: number) =>
    Array.from({ length: 36 }, (_, k) => text(k % 2 ? '30' : String(6 + k / 2), 100 + k * 20, y));
  const read = (labels: string[]) =>
    parseTimeline(
      [
        {
          pageNumber: 1,
          width: 900,
          height: 600,
          source: 'text',
          kind: 'text',
          items: [
            text('Mo 2.11.', 20, 510),
            ...axis(500),
            text('Di 3.11.', 20, 410),
            ...axis(400),
            ...labels.map((l, i) => text(l, 380 + i * 60, 481)),
          ],
          shapes: [{ x0: 340, x1: 680, y0: 480, y1: 490, color: '#ffff00' }],
        },
      ],
      { members: [], reference: '2026-11-01', filename: 'KW 45 FILIALE 26.pdf' },
    ).rows[0]!;

  it('never takes the break as the shift time', () => {
    const row = read(['8', 'David', 'P:', '14:30-15', '12:00-20:30']);
    expect([row.start, row.end]).toEqual(['12:00', '20:30']);
    expect(row.brk).toEqual({ minutes: 30, start: '14:30', end: '15:00' });
  });

  it('reads the shift from the bar when only the break is printed', () => {
    const row = read(['8', 'David', 'P:', '14:30-15']);
    expect(row.start === '14:30').toBe(false);
    expect(row.brk).toMatchObject({ start: '14:30' });
  });
});

describe('timeline roster, week 1', () => {
  it('detects the layout, the week from the file name and skips the blank page', async () => {
    const result = await run('09-timeline-week.pdf', 'KW 45 FILIALE 26.pdf');
    expect(result.method).toBe('text');
    expect(result.pageCount).toBe(2);
    expect(result.pages.map((p) => p.kind)).toEqual(['text', 'blank']);
    expect(result.parsed.layout).toBe('timeline');
    expect(result.parsed.weekStart).toBe('2026-11-02');
    expect(result.parsed.issues.map((i) => i.code)).toContain('blankPagesSkipped');
    expect(result.parsed.document).toMatchObject({
      weekSource: 'filename',
      skippedPages: [{ page: 2, reason: 'blank' }],
    });
  });

  it('extracts every shift with the right person, day, times and break', async () => {
    const result = await run('09-timeline-week.pdf', 'KW 45 FILIALE 26.pdf');
    expect(result.parsed.rows.map(shift)).toEqual([
      // Two shifts on one bar row (different colours, touching).
      ['jonas', '2026-11-02', '08:00', '16:30', 30, null],
      ['samuel', '2026-11-02', '16:30', '20:30', 0, null],
      ['mira', '2026-11-02', '16:30', '22:30', 0, null],
      // Break from the bar gap, length confirmed by the printed paid hours (8,5).
      ['tomas', '2026-11-03', '07:30', '16:30', 30, '14:00'],
      ['mira', '2026-11-03', '12:00', '18:30', 30, '16:00'],
      ['jonas', '2026-11-03', '18:30', '22:30', 0, null],
      ['samuel', '2026-11-04', '11:30', '20:30', 30, '16:00'],
      ['tomas', '2026-11-04', '17:00', '22:30', 0, null],
      ['jonas', '2026-11-05', '07:30', '15:30', 30, '14:00'],
      ['mira', '2026-11-05', '17:00', '22:30', 0, null],
      // 7:45 start drawn in the 7:30 column: printed time wins.
      ['lena', '2026-11-06', '07:45', '15:30', 30, '14:00'],
      ['tomas', '2026-11-06', '12:00', '21:30', 30, '14:30'],
      ['lena', '2026-11-07', '07:45', '15:30', 30, '14:00'],
      ['samuel', '2026-11-07', '16:30', '22:30', 0, null],
      ['mira', '2026-11-08', '12:00', '16:30', 0, null],
    ]);
  });

  it('never turns opening hours, the staff list or cell borders into shifts', async () => {
    const result = await run('09-timeline-week.pdf', 'KW 45 FILIALE 26.pdf');
    const doc = result.parsed.document as {
      openingHours: { date: string; open: string; close: string }[];
      staffList: string[];
      notes: string[];
      vacations: { name: string; from: number; to: number }[];
    };
    expect(doc.openingHours).toHaveLength(7);
    expect(doc.openingHours[0]).toMatchObject({
      date: '2026-11-02',
      open: '09:00',
      close: '22:00',
    });
    expect(doc.staffList).toContain('Hofbauer');
    expect(doc.notes).toContain('Urlaub in dieser Woche: Lena MO-DO');
    expect(doc.vacations).toEqual([{ name: 'Lena', from: 1, to: 4, text: 'Lena MO-DO' }]);
    expect(result.parsed.rows.some((r) => /offen/i.test(r.sourceText))).toBe(false);
    expect(result.parsed.rows.every((r) => r.extractedName !== null)).toBe(true);
  });

  it('matches nicknames through aliases and keeps colours as metadata only', async () => {
    const result = await run('09-timeline-week.pdf', 'KW 45 FILIALE 26.pdf');
    const sam = result.parsed.rows[1]!;
    expect(sam.extractedName).toBe('Sam');
    expect(sam.matchedMembershipId).toBe('samuel');
    expect(codes(sam)).not.toContain('fuzzyName');
    expect(sam.metadata).toMatchObject({
      importer: 'pdf-timeline',
      color: '#ffff00',
      printedHours: 4,
      dayLabel: 'Mo 2.11.',
    });
    // First names are unique matches, but still flagged for a look.
    expect(codes(result.parsed.rows[0]!)).toContain('fuzzyName');
  });

  it('records where a break came from', async () => {
    const result = await run('09-timeline-week.pdf', 'KW 45 FILIALE 26.pdf');
    const [monday, , , tuesday] = result.parsed.rows;
    expect(monday!.metadata).toMatchObject({ breakSource: 'hours', printedHours: 8 });
    expect(codes(monday!)).toContain('breakPositionUnknown');
    expect(tuesday!.metadata).toMatchObject({
      breakSource: 'barGapAndHours',
      breakMark: true,
      breakGaps: [{ start: '14:00', end: '14:30' }],
    });
  });

  it('warns when the printed date does not fit the week, and uses the weekday', async () => {
    const result = await run('09-timeline-week.pdf', 'KW 45 FILIALE 26.pdf');
    const sunday = result.parsed.rows[result.parsed.rows.length - 1]!;
    expect(sunday.shiftDate).toBe('2026-11-08');
    expect(sunday.metadata).toMatchObject({ dayLabel: 'So 12.11.', printedDate: '2026-11-12' });
    expect(codes(sunday)).toContain('dateConflict');
    expect(sunday.confidence).toBeLessThan(0.75);
  });

  it('flags another name on a bar, and drops it once the label is ignored', async () => {
    const flagged = await run('09-timeline-week.pdf', 'KW 45 FILIALE 26.pdf');
    expect(flagged.parsed.rows[0]!.matchedMembershipId).toBe('jonas');
    expect(codes(flagged.parsed.rows[0]!)).toContain('extraLabel');
    expect(flagged.parsed.rows[0]!.metadata).toMatchObject({ extraLabels: ['Gast Chef'] });

    const ignored = await run('09-timeline-week.pdf', 'KW 45 FILIALE 26.pdf', ['Gast Chef']);
    expect(codes(ignored.parsed.rows[0]!)).not.toContain('extraLabel');
    expect(ignored.parsed.rows[0]!.metadata).toMatchObject({
      extraLabels: [],
      ignoredLabels: ['Gast Chef'],
    });
  });

  it('finds the week from the day labels when the file name has none', async () => {
    const result = await run('09-timeline-week.pdf', 'plan.pdf');
    expect(result.parsed.weekStart).toBe('2026-11-02');
    expect(result.parsed.document).toMatchObject({ weekSource: 'dayLabels' });
    expect(result.parsed.rows[0]!.shiftDate).toBe('2026-11-02');
  });
});

describe('timeline roster, week 2 (different columns, missing and unclear information)', () => {
  const load = () => run('10-timeline-week-variant.pdf', 'KW 46 FILIALE 26.pdf');

  it('extracts the shifts of a differently laid out week', async () => {
    const result = await load();
    expect(result.parsed.weekStart).toBe('2026-11-09');
    expect(result.parsed.rows.map(shift)).toEqual([
      // Gap without a "P:" label is still the break.
      ['lena', '2026-11-09', '08:00', '15:30', 30, '14:30'],
      ['tomas', '2026-11-09', '14:30', '20:30', 0, null],
      ['?Jonsa', '2026-11-10', '12:00', '20:30', 30, '16:00'],
      ['lena', '2026-11-11', '08:00', '14:00', 0, null],
      ['mira', '2026-11-11', '17:00', '22:30', null, null],
      ['samuel', '2026-11-12', '10:30', '20:30', 30, null],
      // Same colour, two shifts: split, no break invented between them.
      ['jonas', '2026-11-13', '08:00', '12:00', 0, null],
      ['mira', '2026-11-13', '13:00', '17:00', 0, null],
    ]);
  });

  it('leaves an unclear name unmatched instead of guessing', async () => {
    const result = await load();
    const row = result.parsed.rows[2]!;
    expect(row.extractedName).toBe('Jonsa');
    expect(row.matchedMembershipId).toBe(null);
    expect(codes(row)).toEqual(expect.arrayContaining(['unmatchedEmployee', 'lowConfidence']));
  });

  it('reads times from the bar when none are printed, with a warning', async () => {
    const result = await load();
    const row = result.parsed.rows[4]!;
    expect(codes(row)).toEqual(expect.arrayContaining(['timesFromBar', 'lowConfidence']));
  });

  it('flags a break where the bar gap and the paid hours disagree', async () => {
    const result = await load();
    const row = result.parsed.rows[5]!;
    expect(codes(row)).toContain('breakConflict');
    expect(row.breakStart).toBe(null);
    expect(row.metadata).toMatchObject({ breakGaps: [{ start: '15:00', end: '16:00' }] });
  });

  it('warns about a shift during a noted vacation', async () => {
    const result = await load();
    expect(codes(result.parsed.rows[1]!)).toContain('duringVacation');
    expect(codes(result.parsed.rows[0]!)).not.toContain('duringVacation');
  });

  it('calibrates the time axis per document (columns differ between weeks)', async () => {
    const [a, b] = await Promise.all([
      extractPdfText(pdf('09-timeline-week.pdf')),
      extractPdfText(pdf('10-timeline-week-variant.pdf')),
    ]);
    const bars = (p: typeof a) => p.pages[0]!.shapes!.filter((s) => s.color === '#ffff00');
    expect(bars(a)[0]!.x0 === bars(b)[0]!.x0).toBe(false);
  });
});

describe('timeline helpers', () => {
  it('reads week and year from file names', () => {
    expect(weekFromFilename('KW 45 VILLACH 26.pdf')).toBe('2026-11-02');
    expect(weekFromFilename('KW46_2026_Plan.pdf')).toBe('2026-11-09');
    expect(weekFromFilename('Dienstplan.pdf')).toBe(null);
    expect(weekFromFilename('KW 45.pdf')).toBe(null); // no year: decided from the dates
  });

  it('maps positions to times through uneven anchors and drops a misdrawn anchor', () => {
    const scale = buildScale(
      [
        { x: 100, minutes: 480 },
        { x: 120, minutes: 510 },
        { x: 170, minutes: 600 },
        { x: 110, minutes: 630 }, // not monotonic: dropped
        { x: 200, minutes: 660 },
      ],
      'bars',
    )!;
    expect(Math.round(scale.toMinutes(145))).toBe(555);
    expect(Math.round(scale.toX(540))).toBe(137);
    expect(scale.anchors).toBe(4);
  });
});

// ---------------------------------------------------------------------------
// Real plans (local only). Expected results live next to the files, outside git.
const PRIVATE = new URL('private/', FIXTURES);
const expectedFile = new URL('expected.json', PRIVATE);

interface PrivateCase {
  file: string;
  filename: string;
  members: Member[];
  ignoredLabels: string[];
  weekStart: string;
  rows: (string | number | null)[][];
  dateConflicts: number;
}

if (existsSync(expectedFile)) {
  const cases = JSON.parse(readFileSync(expectedFile, 'utf8')) as PrivateCase[];
  describe('real branch plans (private fixtures)', () => {
    for (const c of cases) {
      it(`${c.filename}: every shift, break and date as verified by hand`, async () => {
        const result = await runPdfPipeline(
          new Uint8Array(readFileSync(new URL(c.file, PRIVATE))),
          {
            members: c.members,
            reference: '2026-11-01',
            ocr: null,
            filename: c.filename,
            ignoredLabels: c.ignoredLabels,
          },
        );
        expect(result.parsed.layout).toBe('timeline');
        expect(result.parsed.weekStart).toBe(c.weekStart);
        expect(result.pages.map((p) => p.kind)).toEqual(['text', 'blank']);
        expect(result.parsed.rows.map(shift)).toEqual(c.rows);
        expect(result.parsed.rows.filter((r) => codes(r).includes('dateConflict'))).toHaveLength(
          c.dateConflicts,
        );
      });
    }
  });
}
