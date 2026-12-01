import { zonedTimeToUtc } from '@/shared/utils/datetime';

import {
  buildAgenda,
  describeShift,
  monthlyHistory,
  shiftPhase,
  shiftsStartingBetween,
  summarizePlanned,
  weeklyHistory,
} from '../employeeOverview';
import type { ShiftBreak } from '../types';

/** A shift typed in Vienna local time; `endDay` defaults to the start day. */
function vienna(
  id: string,
  day: string,
  start: string,
  end: string,
  options: {
    endDay?: string;
    breaks?: ShiftBreak[];
    status?: 'scheduled' | 'cancelled';
  } = {},
) {
  return {
    id,
    startsAt: zonedTimeToUtc(day, start).toISOString(),
    endsAt: zonedTimeToUtc(options.endDay ?? day, end).toISOString(),
    breaks: options.breaks ?? [],
    status: options.status ?? ('scheduled' as const),
  };
}

const unpaid = (day: string, start: string, end: string): ShiftBreak => ({
  startsAt: zonedTimeToUtc(day, start).toISOString(),
  endsAt: zonedTimeToUtc(day, end).toISOString(),
  isPaid: false,
});

describe('Europe/Vienna DST transitions (2026: 29 Mar spring forward, 25 Oct fall back)', () => {
  it('counts a night shift across spring-forward as 7 real hours, not 8', () => {
    // 28 Mar 22:00 → 29 Mar 06:00 wall clock; 02:00–03:00 does not exist.
    const s = vienna('a', '2026-03-28', '22:00', '06:00', { endDay: '2026-03-29' });
    expect(s.startsAt).toBe('2026-03-28T21:00:00.000Z'); // CET, UTC+1
    expect(s.endsAt).toBe('2026-03-29T04:00:00.000Z'); // CEST, UTC+2
    const d = describeShift(s);
    expect(d.spanMinutes).toBe(7 * 60);
    expect(d.plannedMinutes).toBe(7 * 60);
    expect(d.clockChangeMinutes).toBe(60);
    expect(d.overnight).toBe(true);
    expect(d.startDay).toBe('2026-03-28');
    expect(d.endDay).toBe('2026-03-29');
  });

  it('counts a night shift across fall-back as 9 real hours, not 8', () => {
    // 24 Oct 22:00 → 25 Oct 06:00 wall clock; 02:00–03:00 happens twice.
    const s = vienna('b', '2026-10-24', '22:00', '06:00', { endDay: '2026-10-25' });
    expect(s.startsAt).toBe('2026-10-24T20:00:00.000Z'); // CEST
    expect(s.endsAt).toBe('2026-10-25T05:00:00.000Z'); // CET
    const d = describeShift(s);
    expect(d.spanMinutes).toBe(9 * 60);
    expect(d.clockChangeMinutes).toBe(-60);
  });

  it('subtracts an unpaid break that lies inside the repeated hour', () => {
    // 22:00–06:00 with an unpaid break 01:00–01:30 on 25 Oct = 9h − 0:30.
    const s = vienna('c', '2026-10-24', '22:00', '06:00', {
      endDay: '2026-10-25',
      breaks: [unpaid('2026-10-25', '01:00', '01:30')],
    });
    expect(describeShift(s).plannedMinutes).toBe(8 * 60 + 30);
    expect(describeShift(s).unpaidBreakMinutes).toBe(30);
  });

  it('reports no clock change on ordinary days', () => {
    const s = vienna('d', '2026-03-27', '22:00', '06:00', { endDay: '2026-03-28' });
    expect(describeShift(s).clockChangeMinutes).toBe(0);
    expect(describeShift(s).spanMinutes).toBe(8 * 60);
  });

  it('puts the DST week total at the real hours', () => {
    // Week of 23 Mar 2026: four normal 8h days plus the 7h DST night shift.
    const shifts = [
      vienna('1', '2026-03-23', '08:00', '16:00'),
      vienna('2', '2026-03-24', '08:00', '16:00'),
      vienna('3', '2026-03-25', '08:00', '16:00'),
      vienna('4', '2026-03-26', '08:00', '16:00'),
      vienna('5', '2026-03-28', '22:00', '06:00', { endDay: '2026-03-29' }),
    ];
    const [week] = weeklyHistory(shifts, '2026-03-23', 1);
    expect(week).toMatchObject({ shiftCount: 5, plannedMinutes: 4 * 480 + 420 });
  });
});

describe('overnight shifts', () => {
  it('belong to the day, week and month they start in', () => {
    // Tue 31 Mar 2026 22:00 → Wed 1 Apr 06:00 (CEST, no DST change): 8h in March.
    const s = vienna('x', '2026-03-31', '22:00', '06:00', { endDay: '2026-04-01' });
    const [april, march] = monthlyHistory([s], '2026-04-15', 2);
    expect(april).toMatchObject({ start: '2026-04-01', shiftCount: 0, plannedMinutes: 0 });
    expect(march).toMatchObject({ start: '2026-03-01', shiftCount: 1, plannedMinutes: 480 });
    expect(shiftsStartingBetween([s], '2026-04-01', '2026-04-02')).toHaveLength(0);
  });

  it('attributes a Sunday night shift to the week it starts in', () => {
    // Sun 6 Dec 22:00 → Mon 7 Dec 06:00 is in the week of 30 Nov.
    const s = vienna('y', '2026-12-06', '22:00', '06:00', { endDay: '2026-12-07' });
    const [thisWeek, lastWeek] = weeklyHistory([s], '2026-12-07', 2);
    expect(thisWeek!.shiftCount).toBe(0);
    expect(lastWeek).toMatchObject({ start: '2026-11-30', shiftCount: 1, plannedMinutes: 480 });
  });

  it('uses the Vienna day near UTC midnight', () => {
    // 00:30 Vienna on 1 Dec is still 30 Nov in UTC.
    const s = vienna('z', '2026-12-01', '00:30', '08:30');
    expect(s.startsAt).toBe('2026-11-30T23:30:00.000Z');
    const [dec, nov] = monthlyHistory([s], '2026-12-01', 2);
    expect(dec!.shiftCount).toBe(1);
    expect(nov!.shiftCount).toBe(0);
  });

  it('does not call a shift ending exactly at midnight overnight', () => {
    const s = vienna('m', '2026-12-01', '16:00', '00:00', { endDay: '2026-12-02' });
    expect(describeShift(s).overnight).toBe(false);
    expect(describeShift(s).spanMinutes).toBe(480);
  });
});

describe('summarizePlanned', () => {
  it('ignores cancelled shifts and averages per shift', () => {
    const shifts = [
      vienna('1', '2026-12-01', '08:00', '16:30', {
        breaks: [unpaid('2026-12-01', '12:00', '12:30')],
      }), // 8:00
      vienna('2', '2026-12-02', '09:00', '13:00'), // 4:00
      vienna('3', '2026-12-03', '08:00', '16:00', { status: 'cancelled' }),
    ];
    expect(summarizePlanned(shifts)).toEqual({
      shiftCount: 2,
      plannedMinutes: 720,
      averageMinutesPerShift: 360,
    });
  });

  it('returns zeros without shifts', () => {
    expect(summarizePlanned([])).toEqual({
      shiftCount: 0,
      plannedMinutes: 0,
      averageMinutesPerShift: 0,
    });
  });

  it('rounds the average to whole minutes', () => {
    const shifts = [
      vienna('1', '2026-12-01', '08:00', '08:10'),
      vienna('2', '2026-12-02', '08:00', '08:15'),
    ];
    expect(summarizePlanned(shifts).averageMinutesPerShift).toBe(13); // 12.5 → 13
  });
});

describe('monthlyHistory', () => {
  it('lists months newest first across a year boundary', () => {
    const shifts = [
      vienna('1', '2026-11-03', '08:00', '12:00'),
      vienna('2', '2027-01-05', '08:00', '16:00'),
    ];
    const months = monthlyHistory(shifts, '2027-01-20', 3);
    expect(months.map((m) => m.start)).toEqual(['2027-01-01', '2026-12-01', '2026-11-01']);
    expect(months.map((m) => m.plannedMinutes)).toEqual([480, 0, 240]);
  });
});

describe('buildAgenda', () => {
  const now = zonedTimeToUtc('2026-12-02', '02:00'); // Wed 02:00 Vienna

  it('shows a night shift that started yesterday and is still running as today', () => {
    const night = vienna('night', '2026-12-01', '22:00', '06:00', { endDay: '2026-12-02' });
    const later = vienna('later', '2026-12-02', '18:00', '22:00');
    const agenda = buildAgenda([later, night], now);
    expect(agenda.today.map((s) => s.id)).toEqual(['night', 'later']);
    expect(shiftPhase(night, now)).toBe('ongoing');
    // A running shift is not "next".
    expect(agenda.next?.id).toBe('later');
  });

  it('orders upcoming shifts and skips cancelled and finished ones', () => {
    const done = vienna('done', '2026-11-30', '08:00', '16:00');
    const a = vienna('a', '2026-12-04', '08:00', '16:00');
    const b = vienna('b', '2026-12-03', '08:00', '16:00');
    const off = vienna('off', '2026-12-03', '17:00', '20:00', { status: 'cancelled' });
    const agenda = buildAgenda([a, done, off, b], now);
    expect(agenda.today).toEqual([]);
    expect(agenda.next?.id).toBe('b');
    expect(agenda.later.map((s) => s.id)).toEqual(['a']);
    expect(shiftPhase(done, now)).toBe('finished');
  });

  it('works the same regardless of the device timezone (instants only)', () => {
    const s = vienna('s', '2026-12-02', '00:30', '01:30');
    // 00:30–01:30 Vienna on 2 Dec has ended by 02:00 but is still "today".
    expect(buildAgenda([s], now).today.map((x) => x.id)).toEqual(['s']);
    expect(buildAgenda([s], now).next).toBeNull();
  });
});
