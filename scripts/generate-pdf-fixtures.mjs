// Generates the anonymised roster PDFs used by the import tests.
// All names and businesses are fictional. Output: tests/fixtures/pdf/*.pdf
//
//   node scripts/generate-pdf-fixtures.mjs
//
// The scanned fixture is rasterised with macOS `sips` (image only, no text layer). On other
// systems the existing committed file is kept.
import { execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import PDFDocument from 'pdfkit';

const OUT = 'tests/fixtures/pdf';
mkdirSync(OUT, { recursive: true });
const FIXED_DATE = new Date('2026-11-25T08:00:00Z');

function newDoc(layout = 'landscape') {
  const doc = new PDFDocument({
    size: 'A4',
    layout,
    margin: 36,
    info: {
      CreationDate: FIXED_DATE,
      ModDate: FIXED_DATE,
      Producer: 'meroday-fixtures',
      Creator: 'meroday-fixtures',
    },
  });
  doc.font('Helvetica');
  return doc;
}

function save(doc, file) {
  return new Promise((resolve) => {
    const stream = createWriteStream(join(OUT, file));
    stream.on('finish', resolve);
    doc.pipe(stream);
    doc.end();
  });
}

/**
 * Draws a table. `rows` is a list of rows; each cell is a string or
 * { text, span } (horizontal merge) or null (covered by a merge / vertical merge).
 */
function table(doc, { x, y, widths, height = 24, rows, bold = [0] }) {
  rows.forEach((row, r) => {
    let cx = x;
    let col = 0;
    for (const cell of row) {
      if (col >= widths.length) break;
      const span = cell && typeof cell === 'object' ? cell.span : 1;
      const width = widths.slice(col, col + span).reduce((a, b) => a + b, 0);
      doc
        .rect(cx, y + r * height, width, height)
        .lineWidth(0.5)
        .stroke('#888888');
      const text = cell && typeof cell === 'object' ? cell.text : cell;
      if (text) {
        doc
          .font(bold.includes(r) ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(9)
          .fillColor('#000000')
          .text(text, cx + 4, y + r * height + 8, {
            width: width - 8,
            align: span > 1 ? 'center' : 'left',
            lineBreak: false,
          });
      }
      cx += width;
      col += span;
    }
  });
}

const DAYS = [
  'Mo 30.11.',
  'Di 01.12.',
  'Mi 02.12.',
  'Do 03.12.',
  'Fr 04.12.',
  'Sa 05.12.',
  'So 06.12.',
];
const WIDTHS = [150, 88, 88, 88, 88, 88, 88, 88];

// 1. Text-based grid ---------------------------------------------------------
async function textGrid() {
  const doc = newDoc();
  doc
    .font('Helvetica-Bold')
    .fontSize(16)
    .text('Dienstplan Kaffeehaus Lindenhof – KW 49 / 2026', 36, 36);
  doc
    .font('Helvetica')
    .fontSize(10)
    .text('Standort Innere Stadt · Woche 30.11.2026 – 06.12.2026', 36, 60);
  table(doc, {
    x: 36,
    y: 90,
    widths: WIDTHS,
    rows: [
      ['Mitarbeiter:in', ...DAYS],
      [
        'Anna Huber',
        '08:00-16:30 P30',
        '08:00-16:30 P30',
        'frei',
        '14:00-22:00 P30',
        '14:00-22:00 P30',
        'frei',
        'frei',
      ],
      [
        'Lukas Wimmer',
        '06:00-14:30 P30',
        'frei',
        '06:00-14:30 P30',
        'frei',
        '06:00-14:30 P30',
        '10:00-18:30 P30',
        'frei',
      ],
    ],
  });
  return doc;
}

// 2. Scanned: rasterised version of a grid, embedded as an image -------------
async function scanned() {
  const target = join(OUT, '02-scanned.pdf');
  const tmp = join(tmpdir(), `meroday-scan-${process.pid}`);
  mkdirSync(tmp, { recursive: true });
  const source = join(tmp, 'source.pdf');
  await new Promise((resolve) => {
    const doc = newDoc();
    doc.font('Helvetica-Bold').fontSize(16).text('Dienstplan KW 49 / 2026', 36, 36);
    table(doc, {
      x: 36,
      y: 80,
      widths: WIDTHS,
      height: 28,
      rows: [
        ['Mitarbeiter:in', ...DAYS],
        [
          'Sophie Mayr',
          '16:00-23:00 P30',
          'frei',
          '16:00-23:00 P30',
          'frei',
          '16:00-23:00',
          'frei',
          'frei',
        ],
        [
          'Jonas Steiner',
          '07:00-15:00 P30',
          '07:00-15:00 P30',
          'frei',
          'frei',
          '07:00-15:00 P30',
          'frei',
          'frei',
        ],
      ],
    });
    const stream = createWriteStream(source);
    stream.on('finish', resolve);
    doc.pipe(stream);
    doc.end();
  });
  try {
    execFileSync(
      'sips',
      ['-s', 'format', 'png', '-Z', '2400', source, '--out', join(tmp, 'page.png')],
      { stdio: 'ignore' },
    );
  } catch {
    if (existsSync(target)) {
      console.log('sips not available; keeping existing 02-scanned.pdf');
      return null;
    }
    throw new Error('macOS sips is required to create the scanned fixture the first time');
  }
  const doc = newDoc();
  doc.image(readFileSync(join(tmp, 'page.png')), 0, 0, { width: 842, height: 595 });
  rmSync(tmp, { recursive: true, force: true });
  return doc;
}

// 3. Merged cells --------------------------------------------------------------
async function mergedCells() {
  const doc = newDoc();
  const short = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  table(doc, {
    x: 36,
    y: 40,
    widths: WIDTHS,
    rows: [
      // Title merged across the whole table, weekday-only header below it.
      [{ text: 'Schichtplan Service – KW 49 2026', span: 8 }],
      ['Name', ...short],
      // Split shift on Monday: the name cell spans two rows (second row has no name).
      ['Anna Huber', '08:00-12:00', '08:00-16:30', 'frei', { text: 'Urlaub', span: 3 }, 'frei'],
      [null, '17:00-21:00', 'P 30', null, null, null, null, null],
      // A shift written once across Friday and Saturday (merged horizontally).
      [
        'Elif Yilmaz',
        'frei',
        '09:00-17:30 P30',
        '09:00-17:30 P30',
        'frei',
        { text: '10:00-14:00', span: 2 },
        'frei',
      ],
    ],
    bold: [0, 1],
  });
  return doc;
}

// 4. Multiple employees, two pages, "Lastname, Firstname" -------------------
async function multipleEmployees() {
  const doc = newDoc();
  const people = [
    [
      'Huber, Anna',
      '08:00-16:30 P30',
      '08:00-16:30 P30',
      'frei',
      'frei',
      '08:00-16:30 P30',
      'frei',
      'frei',
    ],
    [
      'Wimmer, Lukas',
      '06:00-14:30 P30',
      'frei',
      '06:00-14:30 P30',
      '06:00-14:30 P30',
      'frei',
      'frei',
      'frei',
    ],
    [
      'Mayr, Sophie',
      'frei',
      '16:00-23:00 P30',
      '16:00-23:00 P30',
      'frei',
      'frei',
      '16:00-23:30 P30',
      'frei',
    ],
    [
      'Oberhauser-Kleinschmidt, Maximilian',
      '10:00-18:30 P30',
      '10:00-18:30 P30',
      'frei',
      'frei',
      'frei',
      'frei',
      '10:00-16:00',
    ],
  ];
  const more = [
    [
      'Yilmaz, Elif',
      '14:00-22:00 P30',
      'frei',
      'frei',
      '06:00-14:30 P30',
      'frei',
      'frei',
      '09:00-17:00 P30',
    ],
    [
      'Steiner, Jonas',
      'frei',
      '07:00-15:00 P30',
      'frei',
      'frei',
      '07:00-15:00 P30',
      'frei',
      'frei',
    ],
  ];
  doc.font('Helvetica-Bold').fontSize(14).text('Wochenplan 30.11.2026 – 06.12.2026', 36, 30);
  table(doc, {
    x: 36,
    y: 60,
    widths: [190, 82, 82, 82, 82, 82, 82, 82],
    rows: [['Mitarbeiter:in', ...DAYS], ...people],
  });
  doc.addPage();
  doc
    .font('Helvetica-Bold')
    .fontSize(14)
    .text('Wochenplan 30.11.2026 – 06.12.2026 (Seite 2)', 36, 30);
  table(doc, {
    x: 36,
    y: 60,
    widths: [190, 82, 82, 82, 82, 82, 82, 82],
    rows: [['Mitarbeiter:in', ...DAYS], ...more, ['Summe', '', '', '', '', '', '', '']],
  });
  return doc;
}

// 5. Different date formats (list layout) ------------------------------------
async function dateFormats() {
  const doc = newDoc('portrait');
  doc.font('Helvetica-Bold').fontSize(14).text('Schichtliste Dezember', 40, 40);
  doc.font('Helvetica').fontSize(10);
  const lines = [
    ['Mo 30.11.2026', 'Anna Huber', '08:00 – 16:30', 'Pause 30 min'],
    ['01.12.26', 'Anna Huber', '08:00 - 16:30', 'Pause 30'],
    ['2026-12-02', 'Lukas Wimmer', '06:00-14:30', 'P 30'],
    ['Do, 3. Dezember 2026', 'Lukas Wimmer', '6:00 bis 14:30 Uhr', '30 min Pause'],
    ['Fri Dec 4, 2026', 'Sophie Mayr', '16:00-23:00', 'Break 30'],
    ['05/12/2026', 'Sophie Mayr', '16.00-23.00', 'Pause 0,5 h'],
    ['So 6.12.', 'Jonas Steiner', '10:00-16:00', 'ohne Pause'],
    ['Di 02.12.2026', 'Jonas Steiner', '07:00-15:00', 'P30'],
  ];
  lines.forEach((cells, i) => {
    const y = 80 + i * 22;
    [40, 170, 300, 420].forEach((x, c) => doc.text(cells[c], x, y, { lineBreak: false }));
  });
  return doc;
}

// 6. Overnight shifts -----------------------------------------------------------
async function overnight() {
  const doc = newDoc();
  doc.font('Helvetica-Bold').fontSize(14).text('Nachtdienst Hotel Lindenhof – KW 49 2026', 36, 36);
  table(doc, {
    x: 36,
    y: 70,
    widths: WIDTHS,
    rows: [
      ['Name', ...DAYS],
      [
        'Jonas Steiner',
        '22:00-06:00 P30',
        '22:00-06:00 P30',
        'frei',
        'frei',
        '23:30 - 07:30 P 0:30',
        'frei',
        'frei',
      ],
      [
        'Sophie Mayr',
        'frei',
        'frei',
        '20-4',
        '20:00-04:00 Pause 02:00-02:30',
        'frei',
        '22:00-06:00',
        'frei',
      ],
    ],
  });
  return doc;
}

// 7. Missing break information -----------------------------------------------------
async function missingBreaks() {
  const doc = newDoc('portrait');
  doc.font('Helvetica-Bold').fontSize(14).text('Dienstplan Woche 49/2026', 40, 40);
  doc.font('Helvetica').fontSize(10);
  // Employee headings followed by that person's shifts (no breaks given).
  const blocks = [
    [
      'Anna Huber',
      ['Mo 30.11.2026 08:00-16:30', 'Di 01.12.2026 08:00-12:00', 'Mi 02.12.2026 07:00-17:00'],
    ],
    ['Lukas Wimmer', ['Do 03.12.2026 06:00-14:30', 'Fr 04.12.2026 06:00-14:30 Pause 30']],
  ];
  let y = 80;
  for (const [name, shifts] of blocks) {
    doc.font('Helvetica-Bold').text(name, 40, y);
    y += 18;
    doc.font('Helvetica');
    for (const s of shifts) {
      doc.text(s, 60, y);
      y += 16;
    }
    y += 10;
  }
  return doc;
}

// 8. Ambiguous employee names --------------------------------------------------
async function ambiguousNames() {
  const doc = newDoc();
  doc.font('Helvetica-Bold').fontSize(14).text('Dienstplan KW 49 2026', 36, 36);
  table(doc, {
    x: 36,
    y: 70,
    widths: WIDTHS,
    rows: [
      ['Name', ...DAYS],
      ['T. Berger', '08:00-16:30 P30', 'frei', 'frei', 'frei', 'frei', 'frei', 'frei'],
      ['Anna H.', 'frei', '08:00-16:30 P30', 'frei', 'frei', 'frei', 'frei', 'frei'],
      ['Huber, Anna', 'frei', 'frei', '08:00-16:30 P30', 'frei', 'frei', 'frei', 'frei'],
      ['Sophie Mair', 'frei', 'frei', 'frei', '16:00-23:00 P30', 'frei', 'frei', 'frei'],
      ['Karl Neumann', 'frei', 'frei', 'frei', 'frei', '09:00-17:30 P30', 'frei', 'frei'],
    ],
  });
  return doc;
}

const fixtures = [
  ['01-text-grid.pdf', textGrid],
  ['02-scanned.pdf', scanned],
  ['03-merged-cells.pdf', mergedCells],
  ['04-multiple-employees.pdf', multipleEmployees],
  ['05-date-formats.pdf', dateFormats],
  ['06-overnight.pdf', overnight],
  ['07-missing-breaks.pdf', missingBreaks],
  ['08-ambiguous-names.pdf', ambiguousNames],
];

for (const [file, build] of fixtures) {
  const doc = await build();
  if (doc) await save(doc, file);
  console.log(`wrote ${file}`);
}
