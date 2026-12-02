import { assert, assertEquals } from 'jsr:@std/assert@1';
import { buildCalendar, escapeText, FEED_LABELS, foldLine, utcStamp } from '../ics.ts';

Deno.test('escapes text per RFC 5545', () => {
  assertEquals(escapeText('a,b;c\\d\ne'), 'a\\,b\;c\\\\d\\ne');
});

Deno.test('folds long lines at 75 octets and never splits a character', () => {
  const folded = foldLine('SUMMARY:' + 'ä'.repeat(80));
  for (const part of folded.split('\r\n')) assert(new TextEncoder().encode(part).length <= 75);
  assertEquals(folded.replace(/\r\n /g, ''), 'SUMMARY:' + 'ä'.repeat(80));
});

Deno.test('formats UTC stamps', () => {
  assertEquals(utcStamp('2026-12-02T07:30:00.000Z'), '20261202T073000Z');
});

Deno.test('builds a calendar with a stable UID and cancelled status', () => {
  const ics = buildCalendar(
    [
      {
        id: 'abc',
        startsAt: '2026-12-02T07:30:00Z',
        endsAt: '2026-12-02T15:30:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
        cancelled: false,
        notes: 'Bring key, please',
        positionName: 'Kasse',
        workplaceName: 'Villach',
        breakMinutes: 30,
      },
      {
        id: 'def',
        startsAt: '2026-12-03T07:30:00Z',
        endsAt: '2026-12-03T15:30:00Z',
        updatedAt: '2026-12-01T10:00:00Z',
        cancelled: true,
        notes: null,
        positionName: null,
        workplaceName: null,
        breakMinutes: 0,
      },
    ],
    FEED_LABELS.en,
  );
  assert(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert(ics.endsWith('END:VCALENDAR\r\n'));
  assert(ics.includes('UID:shift-abc@meroday'));
  assert(ics.includes('SUMMARY:Shift · Kasse'));
  assert(ics.includes('LOCATION:Villach'));
  assert(ics.includes('Break: 30 min'));
  assert(ics.includes('STATUS:CANCELLED'));
  assertEquals(ics.split('BEGIN:VEVENT').length - 1, 2);
});
