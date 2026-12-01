import { parsePersisted } from '../calendarSyncStore';

describe('parsePersisted', () => {
  it('returns an empty state for missing or corrupt data', () => {
    const empty = { version: 1, calendarId: null, autoUpdate: true, records: {} };
    expect(parsePersisted(null)).toEqual(empty);
    expect(parsePersisted('not json')).toEqual(empty);
    expect(parsePersisted(JSON.stringify({ version: 2 }))).toEqual(empty);
  });

  it('restores calendar, setting and event ids', () => {
    const stored = {
      version: 1,
      calendarId: 'cal',
      autoUpdate: false,
      records: {
        s1: {
          shiftId: 's1',
          eventId: 'ev1',
          calendarId: 'cal',
          shiftStartsAt: '2026-12-02T07:00:00.000Z',
          fingerprint: 'abc',
          exportedAt: '2026-12-01T10:00:00.000Z',
        },
      },
    };
    expect(parsePersisted(JSON.stringify(stored))).toEqual(stored);
  });

  it('defaults automatic updates to on for older stored data', () => {
    expect(
      parsePersisted(JSON.stringify({ version: 1, calendarId: 'c', records: {} })).autoUpdate,
    ).toBe(true);
  });
});
