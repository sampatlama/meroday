import { zonedTimeToUtc } from '@/shared/utils/datetime';

import type { ShiftBreak } from '../types';
import {
  attributionDay,
  averagePlannedPaidMinutes,
  dailySeries,
  dailyTotals,
  monthlySeries,
  monthlyTotals,
  monthWeekSegments,
  plannedTotals,
  safeShiftWorkingTime,
  shiftWorkingTime,
  weeklySeries,
  weeklyTotals,
  WorkingTimeError,
} from '../workingTime';

/** Vienna wall-clock helper: v('2026-11-30', '08:00') → UTC ISO string. */
const v = (day: string, time: string) => zonedTimeToUtc(day, time).toISOString();

const brk = (startsAt: string, endsAt: string, isPaid: boolean): ShiftBreak => ({
  startsAt,
  endsAt,
  isPaid,
});

type Status = 'scheduled' | 'cancelled';
const shift = (
  startsAt: string,
  endsAt: string,
  breaks: ShiftBreak[] = [],
  status: Status = 'scheduled',
) => ({
  startsAt,
  endsAt,
  breaks,
  status,
});

describe('shiftWorkingTime: duration', () => {
  it('computes a simple day shift without breaks', () => {
    const wt = shiftWorkingTime(shift(v('2026-11-30', '08:00'), v('2026-11-30', '16:00')));
    expect(wt).toEqual({
      elapsedMinutes: 480,
      wallClockMinutes: 480,
      clockChangeMinutes: 0,
      paidBreakMinutes: 0,
      unpaidBreakMinutes: 0,
      plannedPaidMinutes: 480,
      plannedOnTaskMinutes: 480,
      overnight: false,
    });
  });

  it('supports overnight shifts', () => {
    const wt = shiftWorkingTime(shift(v('2026-11-30', '22:00'), v('2026-12-01', '06:00')));
    expect(wt.elapsedMinutes).toBe(480);
    expect(wt.overnight).toBe(true);
  });

  it('does not mark a shift ending exactly at midnight as overnight', () => {
    const wt = shiftWorkingTime(shift(v('2026-11-30', '16:00'), v('2026-12-01', '00:00')));
    expect(wt.elapsedMinutes).toBe(480);
    expect(wt.overnight).toBe(false);
  });

  it('handles a 24-hour shift', () => {
    expect(
      shiftWorkingTime(shift(v('2026-11-30', '07:00'), v('2026-12-01', '07:00'))).elapsedMinutes,
    ).toBe(1440);
  });
});

describe('shiftWorkingTime: daylight saving time (Europe/Vienna)', () => {
  it('spring forward: 22:00–06:00 is 7 h elapsed but 8 h on the clock', () => {
    const wt = shiftWorkingTime(shift(v('2026-03-28', '22:00'), v('2026-03-29', '06:00')));
    expect(wt.elapsedMinutes).toBe(420);
    expect(wt.wallClockMinutes).toBe(480);
    expect(wt.clockChangeMinutes).toBe(60);
    expect(wt.plannedPaidMinutes).toBe(420);
  });

  it('fall back: 22:00–06:00 is 9 h elapsed but 8 h on the clock', () => {
    const wt = shiftWorkingTime(shift(v('2026-10-24', '22:00'), v('2026-10-25', '06:00')));
    expect(wt.elapsedMinutes).toBe(540);
    expect(wt.wallClockMinutes).toBe(480);
    expect(wt.clockChangeMinutes).toBe(-60);
    expect(wt.plannedPaidMinutes).toBe(540);
  });

  it('a break spanning the autumn change counts its real length', () => {
    // 02:30 (summer time) to 02:30 (winter time) is 60 real minutes. Build the instants
    // directly because wall-clock 02:30 is ambiguous on this night.
    const wt = shiftWorkingTime(
      shift('2026-10-24T20:00:00Z', '2026-10-25T05:00:00Z', [
        brk('2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z', false),
      ]),
    );
    expect(wt.unpaidBreakMinutes).toBe(60);
    expect(wt.plannedPaidMinutes).toBe(480);
  });

  it('days without a clock change are unaffected', () => {
    const wt = shiftWorkingTime(shift(v('2026-07-01', '08:00'), v('2026-07-01', '17:00')));
    expect(wt.clockChangeMinutes).toBe(0);
    expect(wt.wallClockMinutes).toBe(wt.elapsedMinutes);
  });

  it('is independent of the device timezone (inputs are UTC instants)', () => {
    // 2026-03-29 is a DST day in Vienna; the result must be the same on any device.
    const wt = shiftWorkingTime(shift('2026-03-28T21:00:00Z', '2026-03-29T04:00:00Z'));
    expect(wt.elapsedMinutes).toBe(420);
  });
});

describe('shiftWorkingTime: paid and unpaid breaks', () => {
  const day = '2026-11-30';

  it('subtracts unpaid breaks only from planned paid time', () => {
    const wt = shiftWorkingTime(
      shift(v(day, '08:00'), v(day, '16:30'), [
        brk(v(day, '12:00'), v(day, '12:30'), false),
        brk(v(day, '10:00'), v(day, '10:10'), true),
      ]),
    );
    expect(wt.elapsedMinutes).toBe(510);
    expect(wt.unpaidBreakMinutes).toBe(30);
    expect(wt.paidBreakMinutes).toBe(10);
    expect(wt.plannedPaidMinutes).toBe(480);
    expect(wt.plannedOnTaskMinutes).toBe(470);
  });

  it('treats an all-paid-break shift as fully paid', () => {
    const wt = shiftWorkingTime(
      shift(v(day, '08:00'), v(day, '16:00'), [brk(v(day, '12:00'), v(day, '12:30'), true)]),
    );
    expect(wt.plannedPaidMinutes).toBe(480);
    expect(wt.plannedOnTaskMinutes).toBe(450);
  });

  it('adds up several unpaid breaks', () => {
    const wt = shiftWorkingTime(
      shift(v(day, '08:00'), v(day, '18:00'), [
        brk(v(day, '10:00'), v(day, '10:15'), false),
        brk(v(day, '13:00'), v(day, '13:30'), false),
      ]),
    );
    expect(wt.unpaidBreakMinutes).toBe(45);
    expect(wt.plannedPaidMinutes).toBe(555);
  });

  it('handles a break after midnight in an overnight shift', () => {
    const wt = shiftWorkingTime(
      shift(v(day, '22:00'), v('2026-12-01', '06:00'), [
        brk(v('2026-12-01', '02:00'), v('2026-12-01', '02:30'), false),
      ]),
    );
    expect(wt.plannedPaidMinutes).toBe(450);
  });

  it('never assumes a break is unpaid when the flag is missing', () => {
    const missingFlag = { startsAt: v(day, '12:00'), endsAt: v(day, '12:30') } as ShiftBreak;
    expect(() => shiftWorkingTime(shift(v(day, '08:00'), v(day, '16:00'), [missingFlag]))).toThrow(
      'Break must state whether it is paid',
    );
  });
});

describe('shiftWorkingTime: invalid data', () => {
  const day = '2026-11-30';
  const cases: [string, ReturnType<typeof shift>][] = [
    ['end before start', shift(v(day, '16:00'), v(day, '08:00'))],
    ['zero length', shift(v(day, '08:00'), v(day, '08:00'))],
    ['unparseable time', shift('nope', v(day, '08:00'))],
    [
      'break outside the shift',
      shift(v(day, '08:00'), v(day, '12:00'), [brk(v(day, '11:45'), v(day, '12:15'), false)]),
    ],
    [
      'overlapping breaks',
      shift(v(day, '08:00'), v(day, '16:00'), [
        brk(v(day, '12:00'), v(day, '12:30'), false),
        brk(v(day, '12:15'), v(day, '12:45'), true),
      ]),
    ],
    [
      'break ending before it starts',
      shift(v(day, '08:00'), v(day, '16:00'), [brk(v(day, '12:30'), v(day, '12:00'), false)]),
    ],
    [
      'unpaid break as long as the shift',
      shift(v(day, '08:00'), v(day, '09:00'), [brk(v(day, '08:00'), v(day, '09:00'), false)]),
    ],
  ];

  it.each(cases)('rejects %s', (_, s) => {
    expect(() => shiftWorkingTime(s)).toThrow(WorkingTimeError);
    expect(safeShiftWorkingTime(s)).toBeNull();
  });

  it('allows a paid break covering the whole shift (still paid time)', () => {
    const wt = shiftWorkingTime(
      shift(v(day, '08:00'), v(day, '09:00'), [brk(v(day, '08:00'), v(day, '09:00'), true)]),
    );
    expect(wt.plannedPaidMinutes).toBe(60);
    expect(wt.plannedOnTaskMinutes).toBe(0);
  });

  it('allows back-to-back breaks', () => {
    const wt = shiftWorkingTime(
      shift(v(day, '08:00'), v(day, '16:00'), [
        brk(v(day, '12:00'), v(day, '12:15'), true),
        brk(v(day, '12:15'), v(day, '12:45'), false),
      ]),
    );
    expect(wt.paidBreakMinutes).toBe(15);
    expect(wt.unpaidBreakMinutes).toBe(30);
  });
});

describe('plannedTotals', () => {
  const day = '2026-11-30';
  const a = shift(v(day, '08:00'), v(day, '16:30'), [brk(v(day, '12:00'), v(day, '12:30'), false)]);
  const b = shift(v(day, '18:00'), v(day, '22:00'), [brk(v(day, '20:00'), v(day, '20:15'), true)]);

  it('sums every component', () => {
    expect(plannedTotals([a, b])).toEqual({
      shiftCount: 2,
      invalidShiftCount: 0,
      elapsedMinutes: 750,
      paidBreakMinutes: 15,
      unpaidBreakMinutes: 30,
      plannedPaidMinutes: 720,
      plannedOnTaskMinutes: 705,
      overnightShiftCount: 0,
      clockChangeShiftCount: 0,
    });
  });

  it('ignores cancelled shifts and counts (but does not guess) invalid ones', () => {
    const cancelled = { ...a, status: 'cancelled' as const };
    const invalid = shift(v(day, '10:00'), v(day, '09:00'));
    const totals = plannedTotals([a, cancelled, invalid]);
    expect(totals.shiftCount).toBe(1);
    expect(totals.invalidShiftCount).toBe(1);
    expect(totals.plannedPaidMinutes).toBe(480);
  });

  it('averages per valid shift', () => {
    expect(averagePlannedPaidMinutes(plannedTotals([a, b]))).toBe(360);
    expect(averagePlannedPaidMinutes(plannedTotals([]))).toBe(0);
  });

  it('counts overnight and clock-change shifts', () => {
    const night = shift(v('2026-10-24', '22:00'), v('2026-10-25', '06:00'));
    const totals = plannedTotals([a, night]);
    expect(totals.overnightShiftCount).toBe(1);
    expect(totals.clockChangeShiftCount).toBe(1);
  });
});

describe('daily, weekly and monthly totals', () => {
  // Week of Mon 23 Nov – Sun 29 Nov and Mon 30 Nov – Sun 6 Dec 2026.
  const shifts = [
    shift(v('2026-11-23', '08:00'), v('2026-11-23', '16:00')), // 8 h, Nov, week 23
    shift(v('2026-11-29', '22:00'), v('2026-11-30', '06:00')), // 8 h overnight Sun→Mon, Nov, week 23
    shift(v('2026-11-30', '08:00'), v('2026-11-30', '16:30'), [
      brk(v('2026-11-30', '12:00'), v('2026-11-30', '12:30'), false),
    ]), // 8 h, Nov, week 30
    shift(v('2026-12-01', '00:30'), v('2026-12-01', '04:30')), // 4 h, Dec, week 30
    shift(v('2026-12-02', '08:00'), v('2026-12-02', '16:00'), [], 'cancelled'),
  ];

  it('attributes a shift to its Vienna start day, not its UTC date', () => {
    // 00:30 Vienna on 1 Dec is 23:30 UTC on 30 Nov.
    expect(attributionDay(shifts[3]!)).toBe('2026-12-01');
  });

  it('computes daily planned hours (overnight shift counts on its start day)', () => {
    expect(dailyTotals(shifts, '2026-11-29').plannedPaidMinutes).toBe(480);
    expect(dailyTotals(shifts, '2026-11-30').plannedPaidMinutes).toBe(480);
    expect(dailyTotals(shifts, '2026-12-02').plannedPaidMinutes).toBe(0);
    expect(dailyTotals(shifts, '2026-12-02').shiftCount).toBe(0);
  });

  it('builds a daily series including empty days', () => {
    expect(
      dailySeries(shifts, ['2026-11-30', '2026-12-01', '2026-12-02']).map((d) => [
        d.start,
        d.plannedPaidMinutes,
      ]),
    ).toEqual([
      ['2026-11-30', 480],
      ['2026-12-01', 240],
      ['2026-12-02', 0],
    ]);
  });

  it('computes weekly planned hours Monday–Sunday', () => {
    const lastWeek = weeklyTotals(shifts, '2026-11-25');
    expect(lastWeek.start).toBe('2026-11-23');
    expect(lastWeek.endExclusive).toBe('2026-11-30');
    expect(lastWeek.plannedPaidMinutes).toBe(960);
    const thisWeek = weeklyTotals(shifts, '2026-12-06');
    expect(thisWeek.start).toBe('2026-11-30');
    expect(thisWeek.plannedPaidMinutes).toBe(720);
    expect(thisWeek.shiftCount).toBe(2);
  });

  it('computes monthly planned hours (overnight shift on the last day stays in its month)', () => {
    const nov = monthlyTotals(shifts, '2026-11-15');
    expect(nov.start).toBe('2026-11-01');
    expect(nov.endExclusive).toBe('2026-12-01');
    expect(nov.plannedPaidMinutes).toBe(1440);
    expect(monthlyTotals(shifts, '2026-12-31').plannedPaidMinutes).toBe(240);
  });

  it('keeps a night shift starting on 31 Mar in March', () => {
    const s = [shift(v('2026-03-31', '22:00'), v('2026-04-01', '06:00'))];
    expect(monthlyTotals(s, '2026-03-01').plannedPaidMinutes).toBe(480);
    expect(monthlyTotals(s, '2026-04-01').plannedPaidMinutes).toBe(0);
  });

  it('counts real elapsed hours in a DST month', () => {
    const s = [
      shift(v('2026-10-24', '22:00'), v('2026-10-25', '06:00')), // 9 h real
      shift(v('2026-10-26', '22:00'), v('2026-10-27', '06:00')), // 8 h
    ];
    expect(monthlyTotals(s, '2026-10-01').plannedPaidMinutes).toBe(1020);
    expect(weeklyTotals(s, '2026-10-24').plannedPaidMinutes).toBe(540);
  });

  it('builds weekly and monthly series newest first', () => {
    expect(
      weeklySeries(shifts, '2026-12-01', 2).map((w) => [w.start, w.plannedPaidMinutes]),
    ).toEqual([
      ['2026-11-30', 720],
      ['2026-11-23', 960],
    ]);
    expect(
      monthlySeries(shifts, '2026-12-01', 3).map((m) => [m.start, m.plannedPaidMinutes]),
    ).toEqual([
      ['2026-12-01', 240],
      ['2026-11-01', 1440],
      ['2026-10-01', 0],
    ]);
  });

  it('crosses year boundaries', () => {
    expect(monthlySeries([], '2027-01-15', 2).map((m) => m.start)).toEqual([
      '2027-01-01',
      '2026-12-01',
    ]);
    expect(weeklyTotals([], '2027-01-01').start).toBe('2026-12-28');
  });
});

describe('monthWeekSegments', () => {
  it('splits a month into calendar weeks clipped to the month', () => {
    // December 2026 starts on a Tuesday and ends on a Thursday.
    const segments = monthWeekSegments([], '2026-12-15');
    expect(segments.map((s) => [s.start, s.endExclusive])).toEqual([
      ['2026-12-01', '2026-12-07'],
      ['2026-12-07', '2026-12-14'],
      ['2026-12-14', '2026-12-21'],
      ['2026-12-21', '2026-12-28'],
      ['2026-12-28', '2027-01-01'],
    ]);
  });

  it('only counts shifts of the month in a straddling week', () => {
    const shifts = [
      shift(v('2026-11-30', '08:00'), v('2026-11-30', '16:00')), // Mon, November
      shift(v('2026-12-01', '08:00'), v('2026-12-01', '12:00')), // Tue, December
    ];
    const [first] = monthWeekSegments(shifts, '2026-12-01');
    expect(first!.plannedPaidMinutes).toBe(240);
    expect(first!.shiftCount).toBe(1);
  });

  it('sums to the monthly total', () => {
    const shifts = [
      shift(v('2026-02-02', '08:00'), v('2026-02-02', '16:00')),
      shift(v('2026-02-28', '22:00'), v('2026-03-01', '06:00')),
    ];
    const total = monthWeekSegments(shifts, '2026-02-10').reduce(
      (sum, s) => sum + s.plannedPaidMinutes,
      0,
    );
    expect(total).toBe(monthlyTotals(shifts, '2026-02-10').plannedPaidMinutes);
    expect(total).toBe(960);
  });
});
