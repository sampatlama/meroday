import { formatMinutesAsHours } from '../duration';

describe('formatMinutesAsHours', () => {
  it.each([
    [0, '0:00'],
    [5, '0:05'],
    [60, '1:00'],
    [450, '7:30'],
    [2400, '40:00'],
  ])('formats %i minutes as %s', (minutes, expected) => {
    expect(formatMinutesAsHours(minutes)).toBe(expected);
  });

  it('rejects negative durations', () => {
    expect(() => formatMinutesAsHours(-1)).toThrow(RangeError);
  });

  it('rejects fractional minutes', () => {
    expect(() => formatMinutesAsHours(1.5)).toThrow(RangeError);
  });
});
