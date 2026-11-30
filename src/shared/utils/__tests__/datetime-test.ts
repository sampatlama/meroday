import {
  addDays,
  formatTime,
  isoWeekday,
  parseDateKey,
  startOfWeek,
  toDateKey,
  weekDays,
  zonedTimeToUtc,
} from '../datetime';

describe('date keys', () => {
  it('parses and validates calendar dates', () => {
    expect(parseDateKey('2026-02-28')).toEqual({ year: 2026, month: 2, day: 28 });
    expect(() => parseDateKey('2026-02-30')).toThrow(RangeError);
    expect(() => parseDateKey('2026-2-3')).toThrow(RangeError);
  });

  it('adds days across month, year and DST boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('uses Monday-based ISO weeks', () => {
    expect(isoWeekday('2026-11-30')).toBe(1); // Monday
    expect(isoWeekday('2026-12-06')).toBe(7); // Sunday
    expect(startOfWeek('2026-12-06')).toBe('2026-11-30');
    expect(startOfWeek('2026-11-30')).toBe('2026-11-30');
    expect(weekDays('2026-11-30')).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
  });
});

describe('toDateKey', () => {
  it('returns the Vienna calendar day, not the UTC day', () => {
    // 23:30 UTC on 30 Nov is 00:30 on 1 Dec in Vienna (UTC+1 in winter).
    expect(toDateKey(new Date('2026-11-30T23:30:00Z'))).toBe('2026-12-01');
    // 22:30 UTC on 30 Jun is 00:30 on 1 Jul in Vienna (UTC+2 in summer).
    expect(toDateKey(new Date('2026-06-30T22:30:00Z'))).toBe('2026-07-01');
  });
});

describe('zonedTimeToUtc', () => {
  it('converts winter and summer wall times', () => {
    expect(zonedTimeToUtc('2026-01-15', '08:00').toISOString()).toBe('2026-01-15T07:00:00.000Z');
    expect(zonedTimeToUtc('2026-07-15', '08:00').toISOString()).toBe('2026-07-15T06:00:00.000Z');
  });

  it('handles the spring-forward gap (29 Mar 2026, 02:00 → 03:00)', () => {
    expect(zonedTimeToUtc('2026-03-29', '01:30').toISOString()).toBe('2026-03-29T00:30:00.000Z');
    expect(zonedTimeToUtc('2026-03-29', '03:00').toISOString()).toBe('2026-03-29T01:00:00.000Z');
    // 02:30 does not exist; it resolves to 03:30 local.
    expect(zonedTimeToUtc('2026-03-29', '02:30').toISOString()).toBe('2026-03-29T01:30:00.000Z');
  });

  it('resolves the fall-back overlap to the earlier instant (25 Oct 2026)', () => {
    expect(zonedTimeToUtc('2026-10-25', '02:30').toISOString()).toBe('2026-10-25T00:30:00.000Z');
    expect(zonedTimeToUtc('2026-10-25', '04:00').toISOString()).toBe('2026-10-25T03:00:00.000Z');
  });

  it('rejects malformed times', () => {
    expect(() => zonedTimeToUtc('2026-01-15', '24:00')).toThrow(RangeError);
    expect(() => zonedTimeToUtc('2026-01-15', '8:00')).toThrow(RangeError);
  });
});

describe('formatTime', () => {
  it('formats in Vienna time with a 24h clock', () => {
    const instant = new Date('2026-07-15T06:05:00Z');
    expect(formatTime(instant, 'de')).toBe('08:05');
    expect(formatTime(instant, 'en')).toBe('08:05');
  });
});
