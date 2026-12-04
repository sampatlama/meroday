import { checkPdfFile, MAX_PDF_BYTES, storagePath } from '../file';
import {
  blockingIssues,
  bulkApprovable,
  currentIssues,
  parseTypedDate,
  rowDetails,
  summarize,
  type ReviewRow,
} from '../review';

const pdfHead = new TextEncoder().encode('%PDF-1.7');

function row(over: Partial<ReviewRow> = {}): ReviewRow {
  return {
    id: 'r1',
    rowIndex: 0,
    extractedName: 'Anna Berger',
    matchedMembershipId: 'm1',
    shiftDate: '2026-12-21',
    startTime: '08:00',
    endTime: '16:00',
    breakMinutes: 30,
    confidence: 0.9,
    reviewStatus: 'pending',
    issues: [],
    ...over,
  };
}

describe('blockingIssues', () => {
  it('accepts a complete row', () => {
    expect(blockingIssues(row())).toEqual([]);
  });

  it('flags every missing field', () => {
    const codes = blockingIssues(
      row({ matchedMembershipId: null, shiftDate: null, startTime: null, endTime: null }),
    ).map((i) => i.code);
    expect(codes).toEqual(['unmatchedEmployee', 'missingDate', 'missingStart', 'missingEnd']);
  });

  it('treats overnight shifts as valid and measures their length across midnight', () => {
    expect(blockingIssues(row({ startTime: '22:00', endTime: '06:00', breakMinutes: 45 }))).toEqual(
      [],
    );
    expect(
      blockingIssues(row({ startTime: '22:00', endTime: '06:00', breakMinutes: 480 })).map(
        (i) => i.code,
      ),
    ).toEqual(['breakTooLong']);
  });

  it('rejects zero-length shifts', () => {
    expect(blockingIssues(row({ startTime: '08:00', endTime: '08:00' }))[0]?.code).toBe(
      'zeroLength',
    );
  });
});

describe('currentIssues', () => {
  it('replaces stale structural issues with fresh checks', () => {
    const r = row({ issues: [{ code: 'missingStart', severity: 'error' }] });
    expect(currentIssues(r)).toEqual([]);
  });

  it('keeps extraction notes such as OCR and missing break info', () => {
    const r = row({
      issues: [
        { code: 'ocrSource', severity: 'info' },
        { code: 'missingBreak', severity: 'warning' },
      ],
    });
    expect(currentIssues(r).map((i) => i.code)).toEqual(['ocrSource', 'missingBreak']);
  });

  it('drops name doubts once an employee is chosen, but keeps them while unmatched', () => {
    const doubts = [{ code: 'ambiguousName', severity: 'warning' as const }];
    expect(currentIssues(row({ issues: doubts }))).toEqual([]);
    expect(
      currentIssues(row({ matchedMembershipId: null, issues: doubts })).map((i) => i.code),
    ).toEqual(['unmatchedEmployee', 'ambiguousName']);
  });
});

describe('summarize', () => {
  it('blocks confirmation while any row is undecided (unmatched rows are never skipped)', () => {
    const s = summarize([
      row({ reviewStatus: 'approved' }),
      row({ id: 'r2', matchedMembershipId: null }),
    ]);
    expect(s).toMatchObject({ pending: 1, unmatched: 1, canConfirm: false });
  });

  it('lets a completed import add restored rows while others stay undecided', () => {
    const rows = [row({ reviewStatus: 'approved' }), row({ id: 'r2' })];
    expect(summarize(rows, true).canConfirm).toBe(true);
    expect(summarize([row({ reviewStatus: 'imported' })], true).canConfirm).toBe(false);
  });

  it('blocks confirmation when an approved row has errors', () => {
    const s = summarize([row({ reviewStatus: 'approved', endTime: null })]);
    expect(s).toMatchObject({ approvedWithErrors: 1, canConfirm: false });
  });

  it('needs at least one approved row', () => {
    expect(summarize([row({ reviewStatus: 'rejected' })]).canConfirm).toBe(false);
  });

  it('allows confirmation once every row is decided and approved rows are valid', () => {
    const s = summarize([
      row({ reviewStatus: 'approved' }),
      row({ id: 'r2', matchedMembershipId: null, reviewStatus: 'rejected' }),
    ]);
    expect(s).toMatchObject({ approved: 1, rejected: 1, unmatched: 0, canConfirm: true });
  });
});

describe('bulkApprovable', () => {
  it('only offers pending rows without errors', () => {
    const rows = [
      row({ id: 'ok' }),
      row({ id: 'bad', matchedMembershipId: null }),
      row({ id: 'done', reviewStatus: 'approved' }),
    ];
    expect(bulkApprovable(rows).map((r) => r.id)).toEqual(['ok']);
  });
});

describe('parseTypedDate', () => {
  it.each([
    ['2026-12-01', '2026-12-01'],
    ['01.12.2026', '2026-12-01'],
    ['1.12.26', '2026-12-01'],
    [' 29.02.2028 ', '2028-02-29'],
  ])('parses %s', (input, expected) => {
    expect(parseTypedDate(input)).toBe(expected);
  });

  it.each(['31.11.2026', '29.02.2027', '12/01/2026', 'Montag', ''])('rejects %s', (input) => {
    expect(parseTypedDate(input)).toBeNull();
  });
});

describe('checkPdfFile', () => {
  const base = { name: 'week.pdf', size: 2048, mimeType: 'application/pdf', head: pdfHead };

  it('accepts a PDF', () => {
    expect(checkPdfFile(base)).toBeNull();
  });

  it('rejects empty and oversized files', () => {
    expect(checkPdfFile({ ...base, size: 0 })).toBe('empty');
    expect(checkPdfFile({ ...base, size: MAX_PDF_BYTES + 1 })).toBe('tooLarge');
  });

  it('checks the file signature, not just the name', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
    expect(checkPdfFile({ ...base, head: png })).toBe('notPdf');
    expect(checkPdfFile({ ...base, name: 'week.docx', mimeType: 'application/msword' })).toBe(
      'notPdf',
    );
  });
});

describe('storagePath', () => {
  it('places files under business/location folders', () => {
    expect(storagePath('b', 'l', 'x')).toBe('b/l/x.pdf');
  });
});

describe('break position', () => {
  it('accepts a break inside the shift', () => {
    expect(
      blockingIssues(row({ startTime: '07:30', endTime: '16:30', breakStart: '14:00' })),
    ).toEqual([]);
  });

  it('blocks a break that reaches past the end or starts before the shift', () => {
    const codes = (over: Partial<ReviewRow>) => blockingIssues(row(over)).map((i) => i.code);
    expect(codes({ startTime: '07:30', endTime: '16:30', breakStart: '16:15' })).toEqual([
      'breakOutsideShift',
    ]);
    expect(codes({ startTime: '12:00', endTime: '18:30', breakStart: '11:00' })).toEqual([
      'breakOutsideShift',
    ]);
  });

  it('handles overnight shifts and breaks without a position', () => {
    expect(
      blockingIssues(row({ startTime: '22:00', endTime: '06:00', breakStart: '02:00' })),
    ).toEqual([]);
    expect(blockingIssues(row({ breakStart: null }))).toEqual([]);
    expect(blockingIssues(row({ breakMinutes: 0, breakStart: '23:00' }))).toEqual([]);
  });

  it('replaces a stale stored breakOutsideShift with the fresh check', () => {
    const fixed = row({
      breakStart: '12:00',
      issues: [{ code: 'breakOutsideShift', severity: 'error' }],
    });
    expect(currentIssues(fixed)).toEqual([]);
  });
});

describe('rowDetails', () => {
  it('reads timeline metadata', () => {
    expect(
      rowDetails({
        importer: 'pdf-timeline',
        color: '#FFFF00',
        dayLabel: 'Di 3.11.',
        printedDate: '2026-11-03',
        printedHours: 8.5,
        barTimes: { start: '07:30', end: '16:30' },
        breakSource: 'barGapAndHours',
        breakGaps: [{ start: '14:00', end: '14:30' }, { start: 1 }],
        extraLabels: ['Arash Philipp'],
        ignoredLabels: [],
      }),
    ).toEqual({
      importer: 'pdf-timeline',
      color: '#FFFF00',
      dayLabel: 'Di 3.11.',
      printedDate: '2026-11-03',
      printedHours: 8.5,
      barTimes: { start: '07:30', end: '16:30' },
      breakSource: 'barGapAndHours',
      breakGaps: [{ start: '14:00', end: '14:30' }],
      extraLabels: ['Arash Philipp'],
      ignoredLabels: [],
    });
  });

  it('ignores missing or malformed values', () => {
    expect(
      rowDetails({ color: 'red; display:none', breakSource: 'magic', printedHours: '8' }),
    ).toMatchObject({ color: null, breakSource: null, printedHours: null, extraLabels: [] });
    expect(rowDetails(null).importer).toBeNull();
  });
});
