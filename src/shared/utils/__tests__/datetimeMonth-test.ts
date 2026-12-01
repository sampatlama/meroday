import {
  addMonths,
  daysInMonth,
  formatMonthYear,
  maxDateKey,
  minDateKey,
  monthDays,
  monthGridDays,
  startOfMonth,
  zoneOffsetMinutes,
} from '../datetime';

describe('month helpers', () => {
  it('finds month starts and adds months across years', () => {
    expect(startOfMonth('2026-12-31')).toBe('2026-12-01');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-01');
    expect(addMonths('2026-01-31', -1)).toBe('2025-12-01');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-01');
  });

  it('counts days including leap years', () => {
    expect(daysInMonth('2026-02-10')).toBe(28);
    expect(daysInMonth('2028-02-10')).toBe(29);
    expect(monthDays('2026-03-01')).toHaveLength(31);
  });

  it('builds a Monday-first grid of whole weeks', () => {
    // December 2026 starts on a Tuesday and ends on a Thursday.
    const grid = monthGridDays('2026-12-15');
    expect(grid[0]).toBe('2026-11-30');
    expect(grid.at(-1)).toBe('2027-01-03');
    expect(grid).toHaveLength(35);
    // March 2026 (DST month) starts on a Sunday: six rows.
    const march = monthGridDays('2026-03-01');
    expect(march[0]).toBe('2026-02-23');
    expect(march).toHaveLength(42);
    expect(new Set(march).size).toBe(42);
  });

  it('formats month names in both languages', () => {
    expect(formatMonthYear('2026-12-01', 'de')).toBe('Dezember 2026');
    expect(formatMonthYear('2026-12-01', 'en')).toBe('December 2026');
  });

  it('picks min and max date keys', () => {
    expect(minDateKey('2026-12-01', '2026-11-30', '2027-01-01')).toBe('2026-11-30');
    expect(maxDateKey('2026-12-01', '2026-11-30', '2027-01-01')).toBe('2027-01-01');
  });
});

describe('zoneOffsetMinutes (Europe/Vienna)', () => {
  it('switches at 01:00 UTC on the DST Sundays', () => {
    expect(zoneOffsetMinutes(new Date('2026-03-29T00:59:00Z'))).toBe(60);
    expect(zoneOffsetMinutes(new Date('2026-03-29T01:00:00Z'))).toBe(120);
    expect(zoneOffsetMinutes(new Date('2026-10-25T00:59:00Z'))).toBe(120);
    expect(zoneOffsetMinutes(new Date('2026-10-25T01:00:00Z'))).toBe(60);
  });
});
