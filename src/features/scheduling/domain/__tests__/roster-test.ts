import { weekDays } from '@/shared/utils/datetime';

import { buildRoster, type RosterMember } from '../roster';
import type { Shift } from '../types';

const days = weekDays('2026-11-30');

const member = (id: string, name: string, departmentId: string | null): RosterMember => ({
  membershipId: id,
  name,
  role: 'employee',
  departmentId,
  defaultPositionId: null,
  locationId: 'loc',
});

let seq = 0;
const shift = (
  membershipId: string | null,
  startsAt: string,
  endsAt: string,
  status: Shift['status'] = 'scheduled',
): Shift => ({
  id: `s${++seq}`,
  scheduleId: 'sched',
  businessId: 'b',
  locationId: 'loc',
  membershipId,
  positionId: null,
  startsAt,
  endsAt,
  notes: null,
  status,
  breaks: [],
});

const departments = [
  { id: 'kitchen', name: 'Küche' },
  { id: 'service', name: 'Service' },
];
const anna = member('anna', 'Anna Huber', 'service');
const ben = member('ben', 'Ben Bauer', 'service');
const carla = member('carla', 'Carla Koch', 'kitchen');
const dora = member('dora', 'Dora Neu', null);
const erik = member('erik', 'Erik Extern', 'kitchen'); // home location elsewhere

describe('buildRoster', () => {
  const shifts = [
    shift('anna', '2026-11-30T07:00:00Z', '2026-11-30T15:00:00Z'),
    shift('anna', '2026-12-01T07:00:00Z', '2026-12-01T15:00:00Z'),
    shift('anna', '2026-12-02T07:00:00Z', '2026-12-02T15:00:00Z', 'cancelled'),
    shift('erik', '2026-12-03T07:00:00Z', '2026-12-03T11:00:00Z'),
    shift(null, '2026-12-04T16:00:00Z', '2026-12-04T22:00:00Z'),
  ];
  const roster = buildRoster(
    [anna, ben, carla, dora],
    [anna, ben, carla, dora, erik],
    departments,
    shifts,
    days,
  );

  it('groups employees by department, alphabetically, "no department" last', () => {
    expect(roster.groups.map((g) => g.departmentName)).toEqual(['Küche', 'Service', null]);
    expect(roster.groups[1]!.rows.map((r) => r.member.name)).toEqual(['Anna Huber', 'Ben Bauer']);
  });

  it('shows every employee, including those without shifts', () => {
    expect(roster.groups.flatMap((g) => g.rows.map((r) => r.member.membershipId)).sort()).toEqual([
      'anna',
      'ben',
      'carla',
      'dora',
      'erik',
    ]);
  });

  it('adds people from other locations who have shifts here', () => {
    const kitchen = roster.groups[0]!.rows.map((r) => r.member.name);
    expect(kitchen).toEqual(['Carla Koch', 'Erik Extern']);
  });

  it('places shifts on their local day and totals planned time without cancelled shifts', () => {
    const annaRow = roster.groups[1]!.rows[0]!;
    expect(annaRow.days['2026-11-30']).toHaveLength(1);
    expect(annaRow.days['2026-12-02']).toHaveLength(1); // cancelled still shown
    expect(annaRow.plannedMinutes).toBe(960);
    expect(annaRow.shiftCount).toBe(2);
  });

  it('collects unassigned shifts separately', () => {
    expect(roster.unassigned.count).toBe(1);
    expect(roster.unassigned.days['2026-12-04']).toHaveLength(1);
    expect(roster.totals).toEqual({ shifts: 4, plannedMinutes: 960 + 240 + 360, unassigned: 1 });
  });

  it('treats unknown departments as "no department"', () => {
    const r = buildRoster([member('x', 'X', 'deleted-dept')], [], departments, [], days);
    expect(r.groups).toMatchObject([{ departmentId: null, departmentName: null }]);
  });
});
