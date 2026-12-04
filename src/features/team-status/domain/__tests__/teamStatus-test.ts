import {
  buildTeamOverview,
  dayDistance,
  memberStatus,
  nextStatusChange,
  shiftProgress,
  type TeamMember,
  type TeamShift,
} from '../teamStatus';

const VIENNA = 'Europe/Vienna';

function shift(id: string, startsAt: string, endsAt: string, breaks: TeamShift['breaks'] = []) {
  return { id, startsAt, endsAt, locationName: 'Villach', breaks };
}

function member(id: string, shifts: TeamShift[], fullName: string | null = id): TeamMember {
  return { membershipId: id, fullName, role: 'employee', avatarPath: null, shifts };
}

// 4 Dec 2026, Vienna is UTC+1: 10:00Z = 11:00 local.
const now = new Date('2026-12-04T10:00:00Z');

describe('memberStatus', () => {
  it('is working when now is inside a shift (start inclusive)', () => {
    const m = member('a', [shift('s', '2026-12-04T10:00:00Z', '2026-12-04T18:00:00Z')]);
    const s = memberStatus(m, now, VIENNA);
    expect(s.status).toBe('working');
    expect(s.currentShift?.id).toBe('s');
  });

  it('is not working at the exact end (end exclusive)', () => {
    const m = member('a', [shift('s', '2026-12-04T02:00:00Z', '2026-12-04T10:00:00Z')]);
    expect(memberStatus(m, now, VIENNA).status).toBe('off');
  });

  it('is upcoming when the next shift starts later the same local day', () => {
    const m = member('a', [shift('s', '2026-12-04T15:00:00Z', '2026-12-04T21:00:00Z')]);
    const s = memberStatus(m, now, VIENNA);
    expect(s.status).toBe('upcoming');
    expect(s.nextShift?.id).toBe('s');
  });

  it('uses the business day: 23:30Z is already tomorrow in Vienna', () => {
    const m = member('a', [shift('s', '2026-12-04T23:30:00Z', '2026-12-05T06:00:00Z')]);
    const s = memberStatus(m, now, VIENNA);
    expect(s.status).toBe('off');
    expect(s.nextShift?.id).toBe('s');
  });

  it('is off duty with the next shift shown when it is on a later day', () => {
    const m = member('a', [shift('s', '2026-12-06T07:00:00Z', '2026-12-06T15:00:00Z')]);
    const s = memberStatus(m, now, VIENNA);
    expect(s.status).toBe('off');
    expect(s.nextShift?.id).toBe('s');
  });

  it('is off duty without a next shift when nothing is scheduled', () => {
    const s = memberStatus(member('a', []), now, VIENNA);
    expect(s).toMatchObject({ status: 'off', currentShift: null, nextShift: null });
  });

  it('prefers the current shift over a later one and keeps the later one as next', () => {
    const m = member('a', [
      shift('later', '2026-12-04T16:00:00Z', '2026-12-04T20:00:00Z'),
      shift('now', '2026-12-04T07:00:00Z', '2026-12-04T11:00:00Z'),
    ]);
    const s = memberStatus(m, now, VIENNA);
    expect(s.status).toBe('working');
    expect(s.currentShift?.id).toBe('now');
    expect(s.nextShift?.id).toBe('later');
  });

  it('handles a split day: after the first shift ends the member becomes upcoming', () => {
    const m = member('a', [
      shift('morning', '2026-12-04T06:00:00Z', '2026-12-04T09:30:00Z'),
      shift('evening', '2026-12-04T16:00:00Z', '2026-12-04T20:00:00Z'),
    ]);
    expect(memberStatus(m, now, VIENNA).status).toBe('upcoming');
  });

  it('treats an overnight shift as working after midnight', () => {
    const m = member('a', [shift('night', '2026-12-04T21:00:00Z', '2026-12-05T05:00:00Z')]);
    expect(memberStatus(m, new Date('2026-12-05T01:00:00Z'), VIENNA).status).toBe('working');
  });

  it('reports a scheduled break in progress, but stays working', () => {
    const m = member('a', [
      shift('s', '2026-12-04T07:00:00Z', '2026-12-04T15:00:00Z', [
        { startsAt: '2026-12-04T09:45:00Z', endsAt: '2026-12-04T10:15:00Z' },
      ]),
    ]);
    const s = memberStatus(m, now, VIENNA);
    expect(s.status).toBe('working');
    expect(s.onBreakUntil).toBe('2026-12-04T10:15:00Z');
    expect(memberStatus(m, new Date('2026-12-04T10:15:00Z'), VIENNA).onBreakUntil).toBeNull();
  });

  it('works on DST days (spring forward in Vienna, 29 March 2026)', () => {
    // 22:00 local on 28 Mar (21:00Z) to 06:00 local on 29 Mar (04:00Z): 7 real hours.
    const m = member('a', [shift('night', '2026-03-28T21:00:00Z', '2026-03-29T04:00:00Z')]);
    expect(memberStatus(m, new Date('2026-03-29T01:30:00Z'), VIENNA).status).toBe('working');
    expect(memberStatus(m, new Date('2026-03-29T04:00:00Z'), VIENNA).status).toBe('off');
  });

  it('respects another business timezone', () => {
    // 16:00Z on 4 Dec is 11:00 in New York, so a 20:00Z start is "later today" there,
    // and 05:00Z the next day (00:00 New York) is tomorrow.
    const at = new Date('2026-12-04T16:00:00Z');
    const later = member('a', [shift('s', '2026-12-04T20:00:00Z', '2026-12-05T02:00:00Z')]);
    expect(memberStatus(later, at, 'America/New_York').status).toBe('upcoming');
    const tomorrow = member('b', [shift('s', '2026-12-05T05:00:00Z', '2026-12-05T10:00:00Z')]);
    expect(memberStatus(tomorrow, at, 'America/New_York').status).toBe('off');
  });
});

describe('buildTeamOverview', () => {
  it('places every member exactly once and sorts each group', () => {
    const members = [
      member('w2', [shift('a', '2026-12-04T07:00:00Z', '2026-12-04T16:00:00Z')], 'Zoe'),
      member('w1', [shift('b', '2026-12-04T08:00:00Z', '2026-12-04T12:00:00Z')], 'Anna'),
      member('u1', [shift('c', '2026-12-04T17:00:00Z', '2026-12-04T21:00:00Z')], 'Ben'),
      member('u2', [shift('d', '2026-12-04T13:00:00Z', '2026-12-04T21:00:00Z')], 'Cleo'),
      member('o2', [], 'Mia'),
      member('o1', [], null),
    ];
    const o = buildTeamOverview(members, now, VIENNA);
    expect(o.total).toBe(6);
    expect(o.working.map((m) => m.membershipId)).toEqual(['w1', 'w2']);
    expect(o.upcoming.map((m) => m.membershipId)).toEqual(['u2', 'u1']);
    expect(o.off.map((m) => m.membershipId)).toEqual(['o1', 'o2']);
    const ids = [...o.working, ...o.upcoming, ...o.off].map((m) => m.membershipId);
    expect(new Set(ids).size).toBe(members.length);
  });
});

describe('nextStatusChange', () => {
  it('returns the nearest shift or break boundary after now', () => {
    const members = [
      member('a', [
        shift('s', '2026-12-04T07:00:00Z', '2026-12-04T15:00:00Z', [
          { startsAt: '2026-12-04T11:00:00Z', endsAt: '2026-12-04T11:30:00Z' },
        ]),
      ]),
      member('b', [shift('t', '2026-12-04T12:00:00Z', '2026-12-04T20:00:00Z')]),
    ];
    expect(nextStatusChange(members, now, VIENNA)?.toISOString()).toBe('2026-12-04T11:00:00.000Z');
  });

  it('falls back to local midnight, when "tomorrow" becomes "today"', () => {
    expect(nextStatusChange([member('a', [])], now, VIENNA)?.toISOString()).toBe(
      '2026-12-04T23:00:00.000Z',
    );
  });

  it('ignores boundaries at or before now', () => {
    const m = member('a', [shift('s', '2026-12-04T02:00:00Z', '2026-12-04T10:00:00Z')]);
    expect(nextStatusChange([m], now, VIENNA)?.toISOString()).toBe('2026-12-04T23:00:00.000Z');
  });
});

describe('dayDistance', () => {
  it('counts local calendar days', () => {
    expect(dayDistance(new Date('2026-12-04T22:00:00Z'), now, VIENNA)).toBe(0);
    expect(dayDistance(new Date('2026-12-04T23:30:00Z'), now, VIENNA)).toBe(1);
    expect(dayDistance(new Date('2026-12-07T08:00:00Z'), now, VIENNA)).toBe(3);
  });
});

describe('shiftProgress', () => {
  const s = { startsAt: '2026-12-04T08:00:00Z', endsAt: '2026-12-04T16:00:00Z' };
  it('runs from 0 at the start to 1 at the end', () => {
    expect(shiftProgress(s, new Date('2026-12-04T08:00:00Z'))).toBe(0);
    expect(shiftProgress(s, new Date('2026-12-04T12:00:00Z'))).toBe(0.5);
    expect(shiftProgress(s, new Date('2026-12-04T16:00:00Z'))).toBe(1);
  });
  it('is clamped outside the shift', () => {
    expect(shiftProgress(s, new Date('2026-12-04T07:00:00Z'))).toBe(0);
    expect(shiftProgress(s, new Date('2026-12-04T17:00:00Z'))).toBe(1);
  });
});
