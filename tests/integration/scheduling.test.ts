/**
 * Manager scheduling end-to-end against the local Supabase stack, using the app's own
 * data layer and validation.
 */
import { signUp } from '@/features/auth/api/authApi';
import { createBusiness, createLocation } from '@/features/businesses/api/businessApi';
import { acceptInvitation, createInvitation } from '@/features/invitations/api/invitationApi';
import {
  createDepartment,
  createPosition,
  createSchedule,
  deleteShift,
  fetchCatalog,
  fetchRosterMembers,
  fetchSchedule,
  fetchScheduleNotifications,
  fetchShiftById,
  fetchShiftsInRange,
  publishSchedule,
  saveMemberAssignment,
  saveShift,
  setShiftStatus,
} from '@/features/scheduling/api/scheduleApi';
import { buildRoster } from '@/features/scheduling/domain/roster';
import { toScheduleChanges } from '@/features/scheduling/domain/scheduleChanges';
import { buildBreakTimes, buildShiftTimes } from '@/features/scheduling/domain/shiftTimes';
import { hasErrors, validateSchedule } from '@/features/scheduling/domain/validation';
import { plannedMinutes } from '@/features/scheduling/domain/workingHours';
import type { AppSupabaseClient } from '@/shared/lib/supabase';
import { addDays, startOfWeek, todayKey, weekDays, zonedTimeToUtc } from '@/shared/utils/datetime';

import { PASSWORD, appClient, expectErrorKey, uniqueEmail } from './helpers';

interface Actor {
  client: AppSupabaseClient;
  userId: string;
}

async function register(label: string, email = uniqueEmail(label)): Promise<Actor> {
  const client = appClient();
  const { session } = await signUp(
    client,
    { fullName: label, email, password: PASSWORD },
    { locale: 'de' },
  );
  return { client, userId: session!.user.id };
}

function times(day: string, start: string, end: string) {
  const r = buildShiftTimes(day, start, end);
  if (!r.ok) throw new Error(r.error);
  return r;
}
function brk(day: string, shiftStart: string, start: string, end: string, isPaid = false) {
  const r = buildBreakTimes(day, shiftStart, start, end);
  if (!r.ok) throw new Error(r.error);
  return { startsAt: r.startsAt, endsAt: r.endsAt, isPaid };
}

describe('manager scheduling workflow', () => {
  // Plan next week so all shifts are in the future.
  const weekStart = addDays(startOfWeek(todayKey()), 7);
  const [mon, tue, wed] = weekDays(weekStart) as [string, string, string];
  const rangeFrom = zonedTimeToUtc(addDays(weekStart, -1), '00:00').toISOString();
  const rangeTo = zonedTimeToUtc(addDays(weekStart, 8), '00:00').toISOString();

  let owner: Actor;
  let employee: Actor;
  let businessId: string;
  let locationId: string;
  let employeeMembershipId: string;
  let scheduleId: string;
  let monShiftId: string;

  beforeAll(async () => {
    owner = await register('sched-owner');
    businessId = await createBusiness(owner.client, {
      name: 'Roster Test GmbH',
      industry: 'hospitality',
      streetAddress: 'Ring 1',
      postalCode: '1010',
      city: 'Wien',
      countryCode: 'AT',
      timezone: 'Europe/Vienna',
    });
    locationId = (await createLocation(owner.client, businessId, { name: 'Zentrale', address: '' }))
      .id;

    const email = uniqueEmail('sched-employee');
    const inv = await createInvitation(owner.client, {
      businessId,
      email,
      role: 'employee',
      locationId,
    });
    employee = await register('Sched Employee', email);
    employeeMembershipId = await acceptInvitation(employee.client, inv.token);
  });

  it('groups the team by department with default positions', async () => {
    await createDepartment(owner.client, businessId, 'Service');
    const { departments } = await fetchCatalog(owner.client, businessId);
    await createPosition(owner.client, {
      businessId,
      name: 'Kellner:in',
      departmentId: departments[0]!.id,
      color: '#0F766E',
    });
    const { positions } = await fetchCatalog(owner.client, businessId);
    await saveMemberAssignment(owner.client, {
      businessId,
      membershipId: employeeMembershipId,
      departmentId: departments[0]!.id,
      defaultPositionId: positions[0]!.id,
    });

    const members = await fetchRosterMembers(owner.client, businessId);
    const roster = buildRoster(
      members.filter((m) => m.role !== 'owner'),
      members,
      departments,
      [],
      weekDays(weekStart),
    );
    expect(roster.groups).toMatchObject([
      { departmentName: 'Service', rows: [{ member: { membershipId: employeeMembershipId } }] },
    ]);
  });

  it('creates shifts with multiple breaks, overnight and open shifts in a draft', async () => {
    scheduleId = (await createSchedule(owner.client, businessId, locationId, weekStart)).id;
    const { positions } = await fetchCatalog(owner.client, businessId);

    const monday = times(mon, '08:00', '17:00');
    monShiftId = await saveShift(owner.client, {
      shiftId: null,
      scheduleId,
      membershipId: employeeMembershipId,
      positionId: positions[0]!.id,
      startsAt: monday.startsAt,
      endsAt: monday.endsAt,
      notes: 'Inventur',
      breaks: [brk(mon, '08:00', '12:00', '12:30'), brk(mon, '08:00', '15:00', '15:15', true)],
    });

    const night = times(tue, '22:00', '06:00');
    await saveShift(owner.client, {
      shiftId: null,
      scheduleId,
      membershipId: employeeMembershipId,
      positionId: null,
      startsAt: night.startsAt,
      endsAt: night.endsAt,
      notes: '',
      breaks: [brk(tue, '22:00', '02:00', '02:30')],
    });

    const open = times(wed, '10:00', '14:00');
    await saveShift(owner.client, {
      shiftId: null,
      scheduleId,
      membershipId: null,
      positionId: null,
      startsAt: open.startsAt,
      endsAt: open.endsAt,
      notes: '',
      breaks: [],
    });

    const shifts = (await fetchShiftsInRange(owner.client, businessId, rangeFrom, rangeTo)).filter(
      (s) => s.scheduleId === scheduleId,
    );
    expect(shifts).toHaveLength(3);
    const mondayShift = shifts.find((s) => s.id === monShiftId)!;
    expect(mondayShift.breaks).toHaveLength(2);
    expect(plannedMinutes(mondayShift)).toBe(9 * 60 - 30); // paid break counts as work
    const nightShift = shifts.find((s) => Date.parse(s.startsAt) === Date.parse(night.startsAt))!;
    expect(plannedMinutes(nightShift)).toBe(8 * 60 - 30);

    // Monday ends 17:00, Tuesday night starts 22:00 the next day: 29h rest, fine.
    // The open shift is a warning, not an error.
    const issues = validateSchedule(shifts, weekStart);
    expect(issues.map((i) => i.code)).toEqual(['unassigned']);
    expect(hasErrors(issues)).toBe(false);
  });

  it('detects overlaps on the client and refuses them on the server', async () => {
    const overlap = times(mon, '16:00', '20:00');
    const draft = {
      id: 'draft',
      scheduleId,
      businessId,
      locationId,
      membershipId: employeeMembershipId,
      positionId: null,
      startsAt: overlap.startsAt,
      endsAt: overlap.endsAt,
      notes: null,
      status: 'scheduled' as const,
      breaks: [],
    };
    const existing = await fetchShiftsInRange(owner.client, businessId, rangeFrom, rangeTo);
    const issues = validateSchedule([...existing, draft], weekStart).filter(
      (i) => i.shiftId === 'draft',
    );
    expect(issues.map((i) => i.code)).toContain('overlap');

    await expectErrorKey(
      saveShift(owner.client, {
        shiftId: null,
        scheduleId,
        membershipId: employeeMembershipId,
        positionId: null,
        startsAt: overlap.startsAt,
        endsAt: overlap.endsAt,
        notes: '',
        breaks: [],
      }),
      'errors.overlap',
    );
  });

  it('keeps drafts invisible to employees', async () => {
    expect(await fetchShiftsInRange(employee.client, businessId, rangeFrom, rangeTo)).toEqual([]);
    expect(await fetchShiftById(employee.client, monShiftId)).toBeNull();
  });

  it('publishes: timestamp, publisher, visibility, notifications', async () => {
    const before = Date.now();
    await publishSchedule(owner.client, scheduleId);

    const schedule = await fetchSchedule(owner.client, locationId, weekStart);
    expect(schedule).toMatchObject({ status: 'published', publishedBy: owner.userId });
    expect(Date.parse(schedule!.publishedAt!)).toBeGreaterThanOrEqual(before - 5000);

    const visible = await fetchShiftsInRange(employee.client, businessId, rangeFrom, rangeTo);
    expect(visible).toHaveLength(2); // own shifts only, not the open shift
    expect(visible.every((s) => s.membershipId === employeeMembershipId)).toBe(true);
    expect(visible.find((s) => s.id === monShiftId)?.breaks).toHaveLength(2);

    const { data: notes } = await employee.client
      .from('notifications')
      .select('type, title, data')
      .eq('type', 'schedule_published');
    expect(notes).toEqual([expect.objectContaining({ title: 'Dienstplan veröffentlicht' })]);

    // Retrying (e.g. after a lost response) is a success and must not notify twice.
    await expect(publishSchedule(owner.client, scheduleId)).resolves.toEqual(expect.any(String));
    const { data: after } = await employee.client
      .from('notifications')
      .select('id')
      .eq('type', 'schedule_published');
    expect(after).toHaveLength(1);
  });

  it('updates a published shift and tells the employee what changed', async () => {
    const later = times(mon, '09:00', '17:00');
    await saveShift(owner.client, {
      shiftId: monShiftId,
      scheduleId,
      membershipId: employeeMembershipId,
      positionId: null,
      startsAt: later.startsAt,
      endsAt: later.endsAt,
      notes: 'Später Beginn',
      breaks: [brk(mon, '09:00', '12:00', '12:30')],
    });

    const { data } = await employee.client
      .from('notifications')
      .select('title, data')
      .eq('type', 'shift_updated');
    expect(data).toHaveLength(1);
    const change = data![0]!.data as {
      change: string;
      old: { starts_at: string };
      new: { starts_at: string };
    };
    expect(change.change).toBe('updated');
    expect(Date.parse(change.old.starts_at)).toBe(
      Date.parse(times(mon, '08:00', '17:00').startsAt),
    );
    expect(Date.parse(change.new.starts_at)).toBe(Date.parse(later.startsAt));
  });

  it('gives the employee shift details and a typed change history', async () => {
    const shift = await fetchShiftById(employee.client, monShiftId);
    expect(shift).toMatchObject({ id: monShiftId, notes: 'Später Beginn' });
    expect(shift!.breaks).toHaveLength(1);

    const changes = toScheduleChanges(
      await fetchScheduleNotifications(employee.client, businessId),
      employeeMembershipId,
    );
    expect(changes.map((c) => c.kind)).toEqual(['updated', 'published']);
    expect(changes[0]).toMatchObject({ shiftId: monShiftId, read: false });
    expect(changes[1]!.weekStart).toBe(weekStart);
    // Managers do not see the employee's inbox.
    expect(await fetchScheduleNotifications(owner.client, businessId)).toEqual([]);
  });

  it('does not delete published shifts but lets managers cancel them', async () => {
    await expectErrorKey(deleteShift(owner.client, monShiftId), 'errors.publishedDelete');
    await setShiftStatus(owner.client, monShiftId, 'cancelled');
    const visible = await fetchShiftsInRange(employee.client, businessId, rangeFrom, rangeTo);
    expect(visible.find((s) => s.id === monShiftId)?.status).toBe('cancelled');
  });

  it('does not let employees change the schedule', async () => {
    const t = times(wed, '08:00', '12:00');
    await expectErrorKey(
      saveShift(employee.client, {
        shiftId: null,
        scheduleId,
        membershipId: employeeMembershipId,
        positionId: null,
        startsAt: t.startsAt,
        endsAt: t.endsAt,
        notes: '',
        breaks: [],
      }),
      'errors.forbidden',
    );
  });

  it('records old and new values of published changes in the audit log', async () => {
    const { data } = await owner.client
      .from('audit_logs')
      .select('action, old_data, new_data')
      .eq('table_name', 'shifts')
      .eq('record_id', monShiftId)
      .eq('action', 'UPDATE');
    const statusChange = (data ?? []).find(
      (row) =>
        (row.old_data as { status?: string })?.status === 'scheduled' &&
        (row.new_data as { status?: string })?.status === 'cancelled',
    );
    expect(statusChange).toBeDefined();
  });
});
