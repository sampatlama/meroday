import type { Shift, ShiftBreak } from '../types';
import {
  hasErrors,
  RULES,
  summarizeIssues,
  validateSchedule,
  validateShiftAlone,
} from '../validation';

const WEEK = '2026-11-30'; // Monday, Vienna winter time (UTC+1)

let seq = 0;
function shift(
  membershipId: string | null,
  startsAt: string,
  endsAt: string,
  breaks: ShiftBreak[] = [],
  status: Shift['status'] = 'scheduled',
): Shift {
  seq += 1;
  return {
    id: `s${seq}`,
    scheduleId: 'sched',
    businessId: 'b',
    locationId: 'l',
    membershipId,
    positionId: null,
    startsAt,
    endsAt,
    notes: null,
    status,
    breaks,
  };
}
const brk = (startsAt: string, endsAt: string, isPaid = false): ShiftBreak => ({
  startsAt,
  endsAt,
  isPaid,
});
const codes = (issues: { code: string }[]) => issues.map((i) => i.code).sort();

/** A normal 8h shift with a 30 min break on a given day (local 08:00–16:30). */
const dayShift = (member: string, day: string) =>
  shift(member, `${day}T07:00:00Z`, `${day}T15:30:00Z`, [
    brk(`${day}T11:00:00Z`, `${day}T11:30:00Z`),
  ]);

describe('single shift rules', () => {
  it('accepts a normal shift', () => {
    expect(validateShiftAlone(dayShift('anna', '2026-12-01'), WEEK)).toEqual([]);
  });

  it('detects invalid time ranges', () => {
    const issues = validateShiftAlone(
      shift('anna', '2026-12-01T15:00:00Z', '2026-12-01T07:00:00Z'),
    );
    expect(issues).toMatchObject([{ code: 'invalidRange', severity: 'error' }]);
  });

  it('accepts overnight shifts', () => {
    const night = shift('anna', '2026-12-01T21:00:00Z', '2026-12-02T05:00:00Z', [
      brk('2026-12-02T01:00:00Z', '2026-12-02T01:30:00Z'),
    ]);
    expect(validateShiftAlone(night, WEEK)).toEqual([]);
  });

  it('rejects shifts longer than 24 hours and outside the week', () => {
    expect(
      codes(
        validateShiftAlone(
          shift('anna', '2026-12-01T07:00:00Z', '2026-12-02T08:00:00Z', [
            brk('2026-12-01T11:00:00Z', '2026-12-01T11:30:00Z'),
          ]),
          WEEK,
        ),
      ),
    ).toContain('tooLong');
    expect(codes(validateShiftAlone(dayShift('anna', '2026-12-08'), WEEK))).toContain(
      'outsideWeek',
    );
  });

  it('detects bad breaks', () => {
    const outside = shift('anna', '2026-12-01T07:00:00Z', '2026-12-01T11:00:00Z', [
      brk('2026-12-01T10:45:00Z', '2026-12-01T11:15:00Z'),
    ]);
    expect(codes(validateShiftAlone(outside))).toEqual(['breakOutsideShift']);

    const overlapping = shift('anna', '2026-12-01T07:00:00Z', '2026-12-01T15:00:00Z', [
      brk('2026-12-01T10:00:00Z', '2026-12-01T10:30:00Z'),
      brk('2026-12-01T10:15:00Z', '2026-12-01T10:45:00Z'),
    ]);
    expect(codes(validateShiftAlone(overlapping))).toContain('breakOverlap');

    const allBreak = shift('anna', '2026-12-01T07:00:00Z', '2026-12-01T07:30:00Z', [
      brk('2026-12-01T07:00:00Z', '2026-12-01T07:30:00Z'),
    ]);
    expect(codes(validateShiftAlone(allBreak))).toContain('noWorkingTime');
  });

  it('warns about a missing break after six hours of work (AZG §11)', () => {
    const noBreak = shift('anna', '2026-12-01T07:00:00Z', '2026-12-01T14:00:00Z');
    expect(validateShiftAlone(noBreak)).toMatchObject([
      { code: 'missingBreak', severity: 'warning' },
    ]);
    // Exactly six hours: no break needed.
    expect(
      validateShiftAlone(shift('anna', '2026-12-01T07:00:00Z', '2026-12-01T13:00:00Z')),
    ).toEqual([]);
    // Paid breaks do not count towards the required break.
    const paidOnly = shift('anna', '2026-12-01T07:00:00Z', '2026-12-01T14:00:00Z', [
      brk('2026-12-01T10:00:00Z', '2026-12-01T10:30:00Z', true),
    ]);
    expect(codes(validateShiftAlone(paidOnly))).toEqual(['missingBreak']);
  });

  it('warns about missing employee assignment', () => {
    expect(validateShiftAlone(dayShift(null as unknown as string, '2026-12-01'))).toMatchObject([
      { code: 'unassigned', severity: 'warning' },
    ]);
  });
});

describe('schedule rules', () => {
  it('detects overlapping shifts for the same employee', () => {
    const a = dayShift('anna', '2026-12-01');
    const b = shift('anna', '2026-12-01T14:00:00Z', '2026-12-01T18:00:00Z');
    const issues = validateSchedule([a, b], WEEK).filter((i) => i.code === 'overlap');
    expect(issues).toHaveLength(2);
    expect(issues.map((i) => i.relatedShiftId).sort()).toEqual([a.id, b.id].sort());
    expect(hasErrors(issues)).toBe(true);
  });

  it('allows the same times for different employees and back-to-back shifts', () => {
    const issues = validateSchedule(
      [
        dayShift('anna', '2026-12-01'),
        dayShift('ben', '2026-12-01'),
        shift('ben', '2026-12-01T15:30:00Z', '2026-12-01T17:00:00Z'),
      ],
      WEEK,
    );
    expect(codes(issues).filter((c) => c === 'overlap')).toEqual([]);
  });

  it('ignores cancelled shifts', () => {
    const issues = validateSchedule(
      [
        dayShift('anna', '2026-12-01'),
        shift('anna', '2026-12-01T14:00:00Z', '2026-12-01T18:00:00Z', [], 'cancelled'),
      ],
      WEEK,
    );
    expect(issues).toEqual([]);
  });

  it('warns when rest between working days is under 11 hours (AZG §12)', () => {
    // Evening shift ends 23:00 Mon, next starts 07:00 Tue: 8h rest.
    const late = shift('anna', '2026-11-30T15:00:00Z', '2026-11-30T22:00:00Z', [
      brk('2026-11-30T18:00:00Z', '2026-11-30T18:30:00Z'),
    ]);
    const early = shift('anna', '2026-12-01T06:00:00Z', '2026-12-01T12:00:00Z');
    const rest = validateSchedule([late, early], WEEK).filter((i) => i.code === 'restPeriod');
    expect(rest).toEqual([
      expect.objectContaining({
        shiftId: early.id,
        relatedShiftId: late.id,
        severity: 'warning',
        params: { restMinutes: 480, requiredMinutes: RULES.minRestMinutes },
      }),
    ]);
  });

  it('accepts exactly 11 hours of rest and split shifts on the same day', () => {
    const late = shift('anna', '2026-11-30T15:00:00Z', '2026-11-30T21:00:00Z');
    const early = shift('anna', '2026-12-01T08:00:00Z', '2026-12-01T14:00:00Z');
    expect(codes(validateSchedule([late, early], WEEK))).not.toContain('restPeriod');

    const morning = shift('anna', '2026-12-02T07:00:00Z', '2026-12-02T11:00:00Z');
    const evening = shift('anna', '2026-12-02T16:00:00Z', '2026-12-02T21:00:00Z');
    expect(codes(validateSchedule([morning, evening], WEEK))).not.toContain('restPeriod');
  });

  it('checks rest periods against shifts outside the week (context)', () => {
    const sundayBefore = shift('anna', '2026-11-29T15:00:00Z', '2026-11-29T22:00:00Z');
    const monday = shift('anna', '2026-11-30T05:00:00Z', '2026-11-30T10:00:00Z');
    const issues = validateSchedule([monday], WEEK, [sundayBefore]);
    expect(issues).toMatchObject([
      { code: 'restPeriod', shiftId: monday.id, relatedShiftId: sundayBefore.id },
    ]);
  });

  it('detects overlaps with shifts at other locations (context) but reports only own shifts', () => {
    const own = dayShift('anna', '2026-12-01');
    const elsewhere = shift('anna', '2026-12-01T13:00:00Z', '2026-12-01T16:00:00Z');
    const issues = validateSchedule([own], WEEK, [elsewhere]).filter((i) => i.code === 'overlap');
    expect(issues).toMatchObject([
      { code: 'overlap', shiftId: own.id, relatedShiftId: elsewhere.id },
    ]);
  });

  it('warns when an employee works more than 10 hours on a day', () => {
    const morning = shift('anna', '2026-12-03T05:00:00Z', '2026-12-03T11:00:00Z');
    const evening = shift('anna', '2026-12-03T13:00:00Z', '2026-12-03T19:00:00Z');
    const issues = validateSchedule([morning, evening], WEEK).filter((i) => i.code === 'longDay');
    expect(issues).toMatchObject([
      { shiftId: morning.id, params: { minutes: 720, maxMinutes: 600 } },
    ]);
  });

  it('summarizes and blocks publishing only on errors', () => {
    const valid = validateSchedule([dayShift(null as unknown as string, '2026-12-01')], WEEK);
    expect(summarizeIssues(valid)).toEqual({ errors: 0, warnings: 1 });
    expect(hasErrors(valid)).toBe(false);

    const invalid = validateSchedule(
      [shift('anna', '2026-12-01T15:00:00Z', '2026-12-01T07:00:00Z')],
      WEEK,
    );
    expect(hasErrors(invalid)).toBe(true);
  });
});
