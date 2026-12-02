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

// ---------------------------------------------------------------------------
// Timeline ("Balkenplan") rosters, modelled on a real spreadsheet export: one section per
// day, a half-hour axis with UNEVEN column widths, shifts as coloured bars, a gap in a bar
// for the break, "P:" in the gap, paid hours in front of the name, an opening-hours box,
// thin cell borders, a staff list on the right, a vacation note and a blank last page.
// All names are fictional.

const SLOT_START = 6 * 60; // first column starts 06:00
const SLOTS = 37; // 06:00 … 24:30
function slotEdges(seed, x0 = 95) {
  const widths = [19.4, 22.2, 15.5, 14.8, 16.8, 14.7, 20.1, 15.6, 12.7, 18.3];
  const edges = [x0];
  for (let i = 0; i < SLOTS; i++) edges.push(edges[i] + widths[(i * 7 + seed) % widths.length]);
  return edges;
}
const xAt = (edges, hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  const slot = (h * 60 + m - SLOT_START) / 30;
  const i = Math.floor(slot);
  return edges[i] + (edges[i + 1] - edges[i]) * (slot - i);
};

/**
 * spec.days: [{ label, rows: [[bar, …], …] }]; a bar is
 * { color, from, to, gap?: [from, to], text: [[time, string], …] } — text positioned at a time.
 * { open: true } bars are opening-hours boxes.
 */
function timeline(spec) {
  const doc = newDoc('landscape');
  const edges = slotEdges(spec.seed);
  const right = edges[edges.length - 1];
  const H = 6.5;
  const fs = 5.2;
  let y = 70;
  const text = (str, x, yy) =>
    doc.font('Helvetica').fontSize(fs).fillColor('#000000').text(str, x, yy, { lineBreak: false });
  text('Urlaub in dieser Woche:', 340, y - 14);
  if (spec.vacation) text(spec.vacation, 420, y - 14);
  text('Filiale Musterstadt', 180, y - 8);
  spec.staff.forEach((line, i) => text(line, right + 2, y + i * H));

  for (const day of spec.days) {
    text(day.label, 116, y);
    y += H;
    // grey axis bar with labels right-aligned at the slot edges
    doc.rect(edges[0], y, right - edges[0], H).fill('#969696');
    for (let i = 0; i < SLOTS; i++) {
      const minutes = SLOT_START + (i + 1) * 30;
      const label = minutes % 60 === 0 ? String(minutes / 60) : '30';
      const w = doc.font('Helvetica').fontSize(fs).widthOfString(label);
      text(label, edges[i + 1] - w - 1.2, y + 1.2);
    }
    y += H;
    for (const row of day.rows) {
      for (const bar of row) {
        const x0 = xAt(edges, bar.from);
        const x1 = xAt(edges, bar.to);
        if (bar.gap) {
          const g0 = xAt(edges, bar.gap[0]);
          const g1 = xAt(edges, bar.gap[1]);
          doc.rect(x0, y, g0 - x0, H).fill(bar.color);
          doc.rect(g1, y, x1 - g1, H).fill(bar.color);
        } else {
          doc.rect(x0, y, x1 - x0, H).fill(bar.color);
        }
        // thin black cell borders at both bar ends (must be ignored by the parser)
        doc.rect(x0 - 0.5, y, 1, H).fill('#000000');
        doc.rect(x1 - 0.5, y, 1, H).fill('#000000');
        for (const [at, str] of bar.text) text(str, xAt(edges, at) + 1, y + 1.2);
      }
      y += H;
    }
    y += H;
  }
  // A blank page, as spreadsheet exports often add.
  doc.addPage();
  doc.rect(100, 100, 40, 10).fill('#ffffff');
  return doc;
}

const Y = '#ffff00';
const R = '#ff0000';
const G = '#00b050';
const B = '#00b0f0';
const OPEN = {
  color: '#00cfff',
  from: '08:00',
  to: '09:00',
  text: [['08:00', 'offen 9:00 bis 22:00']],
};

async function timelineWeek1() {
  return timeline({
    seed: 0,
    vacation: 'Lena MO-DO',
    staff: [
      'Lena',
      'Hofbauer',
      'Tomas',
      'Kral',
      'Mira',
      'Sommer',
      'Samuel',
      'Berg',
      'Jonas',
      'Weiss',
    ],
    days: [
      {
        label: 'Mo 2.11.',
        rows: [
          [
            {
              color: B,
              from: '08:00',
              to: '16:30',
              text: [
                ['08:30', '8'],
                ['10:00', 'Jonas'],
                ['11:00', 'Gast Chef'],
                ['14:30', '8:00-16:30'],
              ],
            },
            {
              color: Y,
              from: '16:30',
              to: '20:30',
              text: [
                ['17:00', '4'],
                ['17:30', 'Sam'],
                ['19:00', '16:30-20:30'],
              ],
            },
          ],
          [
            OPEN,
            {
              color: R,
              from: '16:30',
              to: '22:30',
              text: [
                ['17:00', '6'],
                ['17:30', 'Mira'],
                ['20:00', '16:30-22:30'],
              ],
            },
          ],
        ],
      },
      {
        label: 'Di 3.11.',
        rows: [
          [
            {
              color: Y,
              from: '07:30',
              to: '16:30',
              gap: ['14:00', '14:30'],
              text: [
                ['08:00', '8,5'],
                ['09:00', 'Tomas'],
                ['14:00', 'P:'],
                ['15:00', '7:30-16:30'],
              ],
            },
          ],
          [
            OPEN,
            {
              color: G,
              from: '12:00',
              to: '18:30',
              gap: ['16:00', '16:30'],
              text: [
                ['12:30', '6'],
                ['13:00', 'Mira'],
                ['16:00', 'P:'],
                ['17:00', '12:00-18:30'],
              ],
            },
            {
              color: B,
              from: '18:30',
              to: '22:30',
              text: [
                ['19:00', '4'],
                ['19:30', 'Jonas'],
                ['21:00', '18:30-22:30'],
              ],
            },
          ],
        ],
      },
      {
        label: 'Mi 4.11.',
        rows: [
          [
            {
              color: G,
              from: '11:30',
              to: '20:30',
              gap: ['16:00', '16:30'],
              text: [
                ['12:00', '8,5'],
                ['12:30', 'Samuel'],
                ['16:00', 'P:'],
                ['18:00', '11:30-20:30'],
              ],
            },
          ],
          [
            OPEN,
            {
              color: R,
              from: '17:00',
              to: '22:30',
              text: [
                ['17:30', '5,5'],
                ['18:00', 'Tomas'],
                ['21:00', '17:00-22:30'],
              ],
            },
          ],
        ],
      },
      {
        label: 'Do 5.11.',
        rows: [
          [
            {
              color: Y,
              from: '07:30',
              to: '15:30',
              gap: ['14:00', '14:30'],
              text: [
                ['08:00', '7,5'],
                ['09:00', 'Jonas'],
                ['14:00', 'P:'],
                ['14:30', '7:30-15:30'],
              ],
            },
          ],
          [
            OPEN,
            {
              color: R,
              from: '17:00',
              to: '22:30',
              text: [
                ['17:30', '5,5'],
                ['18:00', 'Mira'],
                ['21:00', '17:00-22:30'],
              ],
            },
          ],
        ],
      },
      {
        label: 'Fr 6.11.',
        rows: [
          [
            {
              color: Y,
              from: '07:30',
              to: '15:30',
              gap: ['14:00', '14:30'],
              text: [
                ['08:00', '7,25'],
                ['09:00', 'Lena'],
                ['14:00', 'P:'],
                ['14:30', '7:45-15:30'],
              ],
            },
          ],
          [
            OPEN,
            {
              color: R,
              from: '12:00',
              to: '21:30',
              gap: ['14:30', '15:00'],
              text: [
                ['12:30', '9'],
                ['13:00', 'Tomas'],
                ['14:30', 'P:'],
                ['19:00', '12:00-21:30'],
              ],
            },
          ],
        ],
      },
      {
        label: 'Sa 7.11.',
        rows: [
          [
            {
              color: Y,
              from: '07:30',
              to: '15:30',
              gap: ['14:00', '14:30'],
              text: [
                ['08:00', '7,25'],
                ['09:00', 'Lena'],
                ['14:00', 'P:'],
                ['14:30', '7:45-15:30'],
              ],
            },
          ],
          [
            OPEN,
            {
              color: G,
              from: '16:30',
              to: '22:30',
              text: [
                ['17:00', '6'],
                ['17:30', 'Samuel'],
                ['20:00', '16:30-22:30'],
              ],
            },
          ],
        ],
      },
      // The printed date is wrong on purpose (week 45 ends on 8.11.).
      {
        label: 'So 12.11.',
        rows: [
          [
            {
              color: R,
              from: '12:00',
              to: '16:30',
              text: [
                ['12:30', '4,5'],
                ['13:00', 'Mira'],
                ['14:30', '12:00-16:30'],
              ],
            },
          ],
          [OPEN],
        ],
      },
    ],
  });
}

async function timelineWeek2() {
  return timeline({
    seed: 3, // different column widths than week 1
    vacation: 'Tomas MO-DI',
    staff: [
      'Lena',
      'Hofbauer',
      'Tomas',
      'Kral',
      'Mira',
      'Sommer',
      'Samuel',
      'Berg',
      'Jonas',
      'Weiss',
    ],
    days: [
      // Break gap without "P:" and paid hours 7 → 30 min, 14:30–15:00.
      {
        label: 'Mo 9.11.',
        rows: [
          [
            {
              color: B,
              from: '08:00',
              to: '15:30',
              gap: ['14:30', '15:00'],
              text: [
                ['08:30', '7'],
                ['10:00', 'Lena'],
                ['13:00', '8:00-15:30'],
              ],
            },
          ],
          [
            OPEN,
            {
              color: Y,
              from: '14:30',
              to: '20:30',
              text: [
                ['15:00', '6'],
                ['16:00', 'Tomas'],
                ['18:30', '14:30-20:30'],
              ],
            },
          ],
        ],
      },
      // Typo: "Jonsa" is not a confident match.
      {
        label: 'Di 10.11.',
        rows: [
          [
            {
              color: G,
              from: '12:00',
              to: '20:30',
              gap: ['16:00', '16:30'],
              text: [
                ['12:30', '8'],
                ['13:00', 'Jonsa'],
                ['16:00', 'P:'],
                ['18:00', '12:00-20:30'],
              ],
            },
          ],
          [OPEN],
        ],
      },
      // A bar without printed times: read from the bar (warning).
      {
        label: 'Mi 11.11.',
        rows: [
          [
            {
              color: Y,
              from: '08:00',
              to: '14:00',
              text: [
                ['08:30', '6'],
                ['09:00', 'Lena'],
                ['12:00', '8:00-14:00'],
              ],
            },
            { color: R, from: '17:00', to: '22:30', text: [['18:00', 'Mira']] },
          ],
          [OPEN],
        ],
      },
      // Hours say 30 min break, the bar gap says 60 min: conflict.
      {
        label: 'Do 12.11.',
        rows: [
          [
            {
              color: G,
              from: '10:30',
              to: '20:30',
              gap: ['15:00', '16:00'],
              text: [
                ['11:00', '9,5'],
                ['11:30', 'Samuel'],
                ['15:00', 'P:'],
                ['18:00', '10:30-20:30'],
              ],
            },
          ],
          [OPEN],
        ],
      },
      // Same colour, two shifts back to back with a gap between them.
      {
        label: 'Fr 13.11.',
        rows: [
          [
            {
              color: Y,
              from: '08:00',
              to: '12:00',
              text: [
                ['08:30', '4'],
                ['09:00', 'Jonas'],
                ['10:00', '8:00-12:00'],
              ],
            },
            {
              color: Y,
              from: '13:00',
              to: '17:00',
              text: [
                ['13:30', '4'],
                ['14:00', 'Mira'],
                ['15:00', '13:00-17:00'],
              ],
            },
          ],
          [OPEN],
        ],
      },
      { label: 'Sa 14.11.', rows: [[OPEN]] },
      { label: 'So 15.11.', rows: [[OPEN]] },
    ],
  });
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
  ['09-timeline-week.pdf', timelineWeek1],
  ['10-timeline-week-variant.pdf', timelineWeek2],
];

for (const [file, build] of fixtures) {
  const doc = await build();
  if (doc) await save(doc, file);
  console.log(`wrote ${file}`);
}
