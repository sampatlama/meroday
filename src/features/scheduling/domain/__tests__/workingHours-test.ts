import type { ShiftBreak } from '../types';
import {
  groupShiftsByDay,
  InvalidShiftError,
  plannedMinutes,
  plannedMinutesByDay,
  safePlannedMinutes,
  shiftSpanMinutes,
  totalPlannedMinutes,
  unpaidBreakMinutes,
} from '../workingHours';

const brk = (startsAt: string, endsAt: string, isPaid = false): ShiftBreak => ({
  startsAt,
  endsAt,
  isPaid,
});
const shift = (startsAt: string, endsAt: string, breaks: ShiftBreak[] = []) => ({
  startsAt,
  endsAt,
  breaks,
  status: 'scheduled' as const,
});

describe('plannedMinutes', () => {
  it('subtracts unpaid breaks only', () => {
    // 08:00–16:30 Vienna with a 30 min unpaid and a 10 min paid break = 8h
    const s = shift('2026-11-30T07:00:00Z', '2026-11-30T15:30:00Z', [
      brk('2026-11-30T11:00:00Z', '2026-11-30T11:30:00Z'),
      brk('2026-11-30T13:00:00Z', '2026-11-30T13:10:00Z', true),
    ]);
    expect(unpaidBreakMinutes(s.breaks)).toBe(30);
    expect(plannedMinutes(s)).toBe(480);
  });

  it('adds up multiple unpaid breaks', () => {
    const s = shift('2026-11-30T07:00:00Z', '2026-11-30T17:00:00Z', [
      brk('2026-11-30T10:00:00Z', '2026-11-30T10:15:00Z'),
      brk('2026-11-30T12:00:00Z', '2026-11-30T12:30:00Z'),
    ]);
    expect(plannedMinutes(s)).toBe(600 - 45);
  });

  it('handles overnight shifts', () => {
    expect(plannedMinutes(shift('2026-11-30T21:00:00Z', '2026-12-01T05:00:00Z'))).toBe(480);
  });

  it('counts real elapsed time across the spring DST change', () => {
    // 22:00 on 28 Mar to 06:00 on 29 Mar 2026 Vienna is only 7h of real time.
    expect(shiftSpanMinutes(shift('2026-03-28T21:00:00Z', '2026-03-29T04:00:00Z'))).toBe(420);
  });

  it('counts real elapsed time across the autumn DST change', () => {
    expect(shiftSpanMinutes(shift('2026-10-24T20:00:00Z', '2026-10-25T05:00:00Z'))).toBe(540);
  });

  it('rejects invalid shifts', () => {
    expect(() => plannedMinutes(shift('2026-11-30T10:00:00Z', '2026-11-30T09:00:00Z'))).toThrow(
      InvalidShiftError,
    );
    expect(() =>
      plannedMinutes(
        shift('2026-11-30T09:00:00Z', '2026-11-30T10:00:00Z', [
          brk('2026-11-30T09:00:00Z', '2026-11-30T10:00:00Z'),
        ]),
      ),
    ).toThrow(InvalidShiftError);
    expect(() => plannedMinutes(shift('not-a-date', '2026-11-30T10:00:00Z'))).toThrow(
      InvalidShiftError,
    );
    expect(safePlannedMinutes(shift('2026-11-30T10:00:00Z', '2026-11-30T09:00:00Z'))).toBe(0);
  });
});

describe('totals and grouping', () => {
  const shifts = [
    shift('2026-12-01T13:00:00Z', '2026-12-01T21:00:00Z', [
      brk('2026-12-01T17:00:00Z', '2026-12-01T17:30:00Z'),
    ]),
    shift('2026-11-30T07:00:00Z', '2026-11-30T15:30:00Z', [
      brk('2026-11-30T11:00:00Z', '2026-11-30T11:30:00Z'),
    ]),
    shift('2026-11-30T23:30:00Z', '2026-12-01T03:30:00Z'), // Tue 00:30–04:30 Vienna
  ];

  it('sums planned minutes and ignores cancelled shifts', () => {
    expect(totalPlannedMinutes(shifts)).toBe(450 + 480 + 240);
    expect(
      totalPlannedMinutes([
        ...shifts,
        { ...shift('2026-12-02T07:00:00Z', '2026-12-02T15:00:00Z'), status: 'cancelled' },
      ]),
    ).toBe(450 + 480 + 240);
  });

  it('groups by Vienna start day and sorts by start time', () => {
    const groups = groupShiftsByDay(shifts);
    expect([...groups.keys()].sort()).toEqual(['2026-11-30', '2026-12-01']);
    expect(groups.get('2026-12-01')?.map((s) => s.startsAt)).toEqual([
      '2026-11-30T23:30:00Z',
      '2026-12-01T13:00:00Z',
    ]);
  });

  it('reports minutes per requested day, including empty days', () => {
    expect(plannedMinutesByDay(shifts, ['2026-11-30', '2026-12-01', '2026-12-02'])).toEqual([
      { date: '2026-11-30', minutes: 480 },
      { date: '2026-12-01', minutes: 690 },
      { date: '2026-12-02', minutes: 0 },
    ]);
  });
});
