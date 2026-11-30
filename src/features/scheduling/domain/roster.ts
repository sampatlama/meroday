import type { DateKey } from '@/shared/utils/datetime';

import type { Shift } from './types';
import { groupShiftsByDay, totalPlannedMinutes } from './workingHours';

export interface RosterMember {
  membershipId: string;
  name: string;
  role: 'owner' | 'manager' | 'employee';
  departmentId: string | null;
  defaultPositionId: string | null;
  locationId: string | null;
}

export interface RosterDepartment {
  id: string;
  name: string;
}

export interface RosterRow {
  member: RosterMember;
  /** Shifts per local day of the week (cancelled shifts included, for display). */
  days: Record<DateKey, Shift[]>;
  /** Planned minutes this week (cancelled shifts excluded). */
  plannedMinutes: number;
  shiftCount: number;
}

export interface RosterGroup {
  departmentId: string | null;
  departmentName: string | null;
  rows: RosterRow[];
}

export interface Roster {
  groups: RosterGroup[];
  unassigned: { days: Record<DateKey, Shift[]>; count: number };
  totals: { shifts: number; plannedMinutes: number; unassigned: number };
}

function emptyDays(days: readonly DateKey[]): Record<DateKey, Shift[]> {
  return Object.fromEntries(days.map((d) => [d, [] as Shift[]]));
}

function distribute(shifts: readonly Shift[], days: readonly DateKey[]): Record<DateKey, Shift[]> {
  const result = emptyDays(days);
  for (const [day, list] of groupShiftsByDay(shifts)) {
    if (day in result) result[day] = list;
  }
  return result;
}

/**
 * Builds the weekly roster grid.
 *
 * Rows: `members` shown for the location, plus anyone else from `allMembers` who already has
 * a shift this week. Rows are grouped by department (alphabetically, "no department" last)
 * and sorted by name. Open shifts are collected in `unassigned`.
 */
export function buildRoster(
  members: readonly RosterMember[],
  allMembers: readonly RosterMember[],
  departments: readonly RosterDepartment[],
  shifts: readonly Shift[],
  days: readonly DateKey[],
): Roster {
  const byMember = new Map<string, Shift[]>();
  const open: Shift[] = [];
  for (const s of shifts) {
    if (s.membershipId === null) open.push(s);
    else byMember.set(s.membershipId, [...(byMember.get(s.membershipId) ?? []), s]);
  }

  const lookup = new Map(allMembers.map((m) => [m.membershipId, m]));
  const rowMembers = new Map(members.map((m) => [m.membershipId, m]));
  for (const id of byMember.keys()) {
    const m = lookup.get(id);
    if (m && !rowMembers.has(id)) rowMembers.set(id, m);
  }

  const departmentName = new Map(departments.map((d) => [d.id, d.name]));
  const groups = new Map<string, RosterGroup>();
  for (const member of rowMembers.values()) {
    const known = member.departmentId && departmentName.has(member.departmentId);
    const key = known ? member.departmentId! : '';
    const group = groups.get(key) ?? {
      departmentId: known ? member.departmentId : null,
      departmentName: known ? departmentName.get(member.departmentId!)! : null,
      rows: [],
    };
    const memberShifts = byMember.get(member.membershipId) ?? [];
    group.rows.push({
      member,
      days: distribute(memberShifts, days),
      plannedMinutes: totalPlannedMinutes(memberShifts),
      shiftCount: memberShifts.filter((s) => s.status !== 'cancelled').length,
    });
    groups.set(key, group);
  }

  const sortedGroups = [...groups.values()]
    .map((g) => ({ ...g, rows: g.rows.sort((a, b) => a.member.name.localeCompare(b.member.name)) }))
    .sort((a, b) => {
      if (a.departmentName === null) return 1;
      if (b.departmentName === null) return -1;
      return a.departmentName.localeCompare(b.departmentName);
    });

  const activeShifts = shifts.filter((s) => s.status !== 'cancelled');
  const openActive = open.filter((s) => s.status !== 'cancelled');
  return {
    groups: sortedGroups,
    unassigned: { days: distribute(open, days), count: openActive.length },
    totals: {
      shifts: activeShifts.length,
      plannedMinutes: totalPlannedMinutes(activeShifts),
      unassigned: openActive.length,
    },
  };
}
