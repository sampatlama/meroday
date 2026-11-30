import {
  buildBreakTimes,
  buildShiftTimes,
  formatTimeOfDay,
  localDay,
  localTimeText,
  parseTimeOfDay,
} from '../shiftTimes';

describe('parseTimeOfDay', () => {
  it.each([
    ['08:00', 480],
    ['8:00', 480],
    ['08.30', 510],
    ['0830', 510],
    [' 23:59 ', 1439],
    ['00:00', 0],
  ])('parses %s', (text, minutes) => {
    expect(parseTimeOfDay(text)).toBe(minutes);
  });

  it.each([['24:00'], ['8'], ['12:60'], ['ab:cd'], ['']])('rejects %s', (text) => {
    expect(parseTimeOfDay(text)).toBeNull();
  });

  it('formats minutes back', () => {
    expect(formatTimeOfDay(510)).toBe('08:30');
  });
});

describe('buildShiftTimes', () => {
  it('converts local Vienna times to UTC (winter, UTC+1)', () => {
    expect(buildShiftTimes('2026-12-01', '08:00', '16:30')).toEqual({
      ok: true,
      startsAt: '2026-12-01T07:00:00.000Z',
      endsAt: '2026-12-01T15:30:00.000Z',
      overnight: false,
    });
  });

  it('treats an end before the start as an overnight shift', () => {
    expect(buildShiftTimes('2026-12-01', '22:00', '06:00')).toEqual({
      ok: true,
      startsAt: '2026-12-01T21:00:00.000Z',
      endsAt: '2026-12-02T05:00:00.000Z',
      overnight: true,
    });
  });

  it('handles the DST night correctly (7 real hours)', () => {
    const r = buildShiftTimes('2026-03-28', '22:00', '06:00');
    expect(r).toMatchObject({
      startsAt: '2026-03-28T21:00:00.000Z',
      endsAt: '2026-03-29T04:00:00.000Z',
    });
  });

  it('reports invalid input', () => {
    expect(buildShiftTimes('2026-12-01', 'x', '16:00')).toEqual({
      ok: false,
      error: 'invalidStart',
    });
    expect(buildShiftTimes('2026-12-01', '08:00', '99')).toEqual({
      ok: false,
      error: 'invalidEnd',
    });
    expect(buildShiftTimes('2026-12-01', '08:00', '08:00')).toEqual({
      ok: false,
      error: 'zeroLength',
    });
  });
});

describe('buildBreakTimes', () => {
  it('places breaks on the shift day', () => {
    expect(buildBreakTimes('2026-12-01', '08:00', '12:00', '12:30')).toEqual({
      ok: true,
      startsAt: '2026-12-01T11:00:00.000Z',
      endsAt: '2026-12-01T11:30:00.000Z',
    });
  });

  it('places early-morning breaks of an overnight shift on the next day', () => {
    expect(buildBreakTimes('2026-12-01', '22:00', '02:00', '02:30')).toEqual({
      ok: true,
      startsAt: '2026-12-02T01:00:00.000Z',
      endsAt: '2026-12-02T01:30:00.000Z',
    });
  });

  it('supports a break crossing midnight', () => {
    expect(buildBreakTimes('2026-12-01', '20:00', '23:45', '00:15')).toMatchObject({
      startsAt: '2026-12-01T22:45:00.000Z',
      endsAt: '2026-12-01T23:15:00.000Z',
    });
  });

  it('rejects invalid breaks', () => {
    expect(buildBreakTimes('2026-12-01', '08:00', '12:00', '12:00').ok).toBe(false);
    expect(buildBreakTimes('2026-12-01', '08:00', 'noon', '12:30').ok).toBe(false);
  });
});

describe('local display', () => {
  it('shows instants in Vienna time and on the Vienna day', () => {
    expect(localTimeText('2026-12-01T23:30:00Z')).toBe('00:30');
    expect(localDay('2026-12-01T23:30:00Z')).toBe('2026-12-02');
  });
});
