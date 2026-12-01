import { zonedTimeToUtc } from '@/shared/utils/datetime';

import { buildEventContent, fingerprint, type EventLabels } from '../eventContent';
import { countActions, executeSync, planSync, pruneRecords, type RecordMap } from '../sync';
import type { DeviceCalendarPort, DeviceEvent, EventContent } from '../types';

const labels: EventLabels = {
  shift: 'Shift',
  workplace: 'Workplace',
  position: 'Position',
  break: 'Unpaid break',
  planned: 'Planned',
  exportedBy: 'Added by Meroday',
};

interface TestShift {
  id: string;
  startsAt: string;
  endsAt: string;
  status: 'scheduled' | 'cancelled';
  notes: string | null;
}

const shift = (
  id: string,
  day: string,
  start: string,
  end: string,
  endDay = day,
  extra: Partial<TestShift> = {},
): TestShift => ({
  id,
  startsAt: zonedTimeToUtc(day, start).toISOString(),
  endsAt: zonedTimeToUtc(endDay, end).toISOString(),
  status: 'scheduled',
  notes: null,
  ...extra,
});

const build = (s: TestShift) =>
  buildEventContent(
    {
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      notes: s.notes,
      positionName: 'Waiter',
      workplaceName: 'Gasthaus Linde',
      plannedText: '8:00 h',
    },
    labels,
  );

const window = {
  fromIso: zonedTimeToUtc('2026-11-23', '00:00').toISOString(),
  toIso: zonedTimeToUtc('2027-02-22', '00:00').toISOString(),
};

/** In-memory device calendar. Pre-existing personal events can be seeded. */
function fakeCalendar(personal: DeviceEvent[] = []) {
  const events = new Map<string, DeviceEvent>(personal.map((e) => [e.id, { ...e }]));
  let next = 1;
  const calls: string[] = [];
  const port: DeviceCalendarPort = {
    getEvent: async (id) => {
      calls.push(`get:${id}`);
      return events.get(id) ?? null;
    },
    createEvent: async (calendarId, c: EventContent) => {
      const id = `ev${next++}`;
      calls.push(`create:${id}`);
      events.set(id, {
        id,
        calendarId,
        title: c.title,
        startDate: c.startDate,
        endDate: c.endDate,
        location: c.location,
        notes: c.notes,
      });
      return id;
    },
    updateEvent: async (id, c) => {
      calls.push(`update:${id}`);
      const e = events.get(id)!;
      Object.assign(e, {
        title: c.title,
        startDate: c.startDate,
        endDate: c.endDate,
        location: c.location,
        notes: c.notes,
      });
    },
    deleteEvent: async (id) => {
      calls.push(`delete:${id}`);
      events.delete(id);
    },
    findEvents: async (calendarId, from, to) =>
      [...events.values()].filter(
        (e) =>
          e.calendarId === calendarId &&
          Date.parse(String(e.startDate)) < to.getTime() &&
          Date.parse(String(e.endDate)) > from.getTime(),
      ),
  };
  return { port, events, calls };
}

async function exportShifts(
  shifts: TestShift[],
  port: DeviceCalendarPort,
  records: RecordMap = {},
  ids = shifts.map((s) => s.id),
) {
  const plan = planSync({
    shifts,
    records,
    window,
    buildContent: build,
    exportShiftIds: new Set(ids),
  });
  return executeSync(plan, records, port, { calendarId: 'cal', now: new Date('2026-12-01') });
}

describe('event content', () => {
  it('keeps the exact instants of an overnight DST shift and pins Europe/Vienna', () => {
    const s = shift('dst', '2026-10-24', '22:00', '06:00', '2026-10-25');
    const c = build(s);
    expect(c.startDate).toBe('2026-10-24T20:00:00.000Z');
    expect(c.endDate).toBe('2026-10-25T05:00:00.000Z'); // 9 real hours
    expect(c.timeZone).toBe('Europe/Vienna');
    expect(c.title).toBe('Waiter · Gasthaus Linde');
    expect(c.location).toBe('Gasthaus Linde');
    expect(c.notes).toContain('Added by Meroday');
  });

  it('fingerprints ignore seconds and line-ending differences from the device', () => {
    const c = build(shift('a', '2026-12-02', '08:00', '16:00'));
    expect(
      fingerprint({
        ...c,
        startDate: c.startDate.replace('.000Z', 'Z'),
        notes: c.notes.replace(/\n/g, '\r\n') + '  ',
      }),
    ).toBe(fingerprint(c));
    expect(fingerprint({ ...c, title: 'Dentist' })).not.toBe(fingerprint(c));
  });
});

describe('exporting', () => {
  it('creates one event per selected shift and stores the device ids', async () => {
    const cal = fakeCalendar();
    const shifts = [
      shift('a', '2026-12-02', '08:00', '16:00'),
      shift('b', '2026-12-03', '22:00', '06:00', '2026-12-04'),
    ];
    const { records, results } = await exportShifts(shifts, cal.port, {}, ['a']);
    expect(results).toEqual([{ shiftId: 'a', action: 'create', outcome: 'created' }]);
    expect(records.a).toMatchObject({ eventId: 'ev1', calendarId: 'cal' });
    expect(records.b).toBeUndefined();
    expect(cal.events.size).toBe(1);
  });

  it('never creates a duplicate when exporting the same shift again', async () => {
    const cal = fakeCalendar();
    const shifts = [shift('a', '2026-12-02', '08:00', '16:00')];
    const first = await exportShifts(shifts, cal.port);
    const plan = planSync({
      shifts,
      records: first.records,
      window,
      buildContent: build,
      exportShiftIds: new Set(['a']),
    });
    expect(plan.actions).toEqual([]);
    expect(plan.unchanged).toEqual(['a']);
    expect(cal.events.size).toBe(1);
  });

  it('adopts an identical existing event instead of duplicating it (lost local records)', async () => {
    const s = shift('a', '2026-12-02', '08:00', '16:00');
    const c = build(s);
    const cal = fakeCalendar([{ id: 'old', calendarId: 'cal', ...c, notes: 'old notes' }]);
    const { records, results } = await exportShifts([s], cal.port);
    expect(results[0]!.outcome).toBe('adopted');
    expect(records.a!.eventId).toBe('old');
    expect(cal.calls.some((x) => x.startsWith('create'))).toBe(false);
  });

  it('does not adopt a personal event that merely overlaps', async () => {
    const s = shift('a', '2026-12-02', '08:00', '16:00');
    const c = build(s);
    const cal = fakeCalendar([{ id: 'dentist', calendarId: 'cal', ...c, title: 'Dentist' }]);
    const { results } = await exportShifts([s], cal.port);
    expect(results[0]!.outcome).toBe('created');
    expect(cal.events.get('dentist')!.title).toBe('Dentist');
  });
});

describe('schedule changes', () => {
  it('updates the exported event when the shift moves, including across DST', async () => {
    const cal = fakeCalendar();
    const before = shift('a', '2026-10-24', '18:00', '23:00');
    const { records } = await exportShifts([before], cal.port);
    const after = shift('a', '2026-10-24', '22:00', '06:00', '2026-10-25');

    const plan = planSync({ shifts: [after], records, window, buildContent: build });
    expect(countActions(plan)).toEqual({ create: 0, update: 1, remove: 0 });
    const result = await executeSync(plan, records, cal.port, { calendarId: 'cal' });
    expect(result.results[0]!.outcome).toBe('updated');
    expect(cal.events.get('ev1')).toMatchObject({
      startDate: '2026-10-24T20:00:00.000Z',
      endDate: '2026-10-25T05:00:00.000Z',
    });
    // Afterwards the plan is clean again.
    expect(
      planSync({ shifts: [after], records: result.records, window, buildContent: build }).actions,
    ).toEqual([]);
  });

  it('removes the event of a cancelled shift', async () => {
    const cal = fakeCalendar();
    const s = shift('a', '2026-12-02', '08:00', '16:00');
    const { records } = await exportShifts([s], cal.port);
    const plan = planSync({
      shifts: [{ ...s, status: 'cancelled' }],
      records,
      window,
      buildContent: build,
    });
    expect(plan.actions[0]).toMatchObject({ type: 'remove', reason: 'cancelled' });
    const result = await executeSync(plan, records, cal.port, { calendarId: 'cal' });
    expect(result.results[0]!.outcome).toBe('removed');
    expect(cal.events.size).toBe(0);
    expect(result.records.a).toBeUndefined();
  });

  it('removes the event of a shift no longer in the schedule, but only inside the window', async () => {
    const cal = fakeCalendar();
    const inside = shift('in', '2026-12-02', '08:00', '16:00');
    const outside = shift('out', '2026-11-02', '08:00', '16:00');
    const { records } = await exportShifts([inside, outside], cal.port);
    const plan = planSync({ shifts: [], records, window, buildContent: build });
    expect(plan.actions).toEqual([
      expect.objectContaining({ type: 'remove', shiftId: 'in', reason: 'notInSchedule' }),
    ]);
  });

  it('removes an exported shift on request', async () => {
    const cal = fakeCalendar();
    const s = shift('a', '2026-12-02', '08:00', '16:00');
    const { records } = await exportShifts([s], cal.port);
    const plan = planSync({
      shifts: [s],
      records,
      window,
      buildContent: build,
      removeShiftIds: new Set(['a']),
    });
    expect(plan.actions[0]).toMatchObject({ type: 'remove', reason: 'userRequest' });
  });
});

describe('protecting the personal calendar', () => {
  async function exportedAndEdited() {
    const cal = fakeCalendar();
    const s = shift('a', '2026-12-02', '08:00', '16:00');
    const { records } = await exportShifts([s], cal.port);
    // The user edits the event in their calendar app.
    cal.events.get('ev1')!.notes = 'Bring the keys for Anna';
    const moved = shift('a', '2026-12-02', '09:00', '17:00');
    return { cal, records, moved };
  }

  it('does not overwrite an event the user edited; reports a conflict', async () => {
    const { cal, records, moved } = await exportedAndEdited();
    const plan = planSync({ shifts: [moved], records, window, buildContent: build });
    const result = await executeSync(plan, records, cal.port, { calendarId: 'cal' });
    expect(result.results[0]!.outcome).toBe('conflict');
    expect(cal.events.get('ev1')!.notes).toBe('Bring the keys for Anna');
    expect(cal.calls.filter((c) => c.startsWith('update'))).toEqual([]);
    expect(result.records.a).toEqual(records.a);
  });

  it('does not delete an edited event of a cancelled shift without consent', async () => {
    const { cal, records, moved } = await exportedAndEdited();
    const plan = planSync({
      shifts: [{ ...moved, status: 'cancelled' }],
      records,
      window,
      buildContent: build,
    });
    const result = await executeSync(plan, records, cal.port, { calendarId: 'cal' });
    expect(result.results[0]!.outcome).toBe('conflict');
    expect(cal.events.has('ev1')).toBe(true);
  });

  it('overwrites only when the user explicitly allows it for that shift', async () => {
    const { cal, records, moved } = await exportedAndEdited();
    const plan = planSync({ shifts: [moved], records, window, buildContent: build });
    const result = await executeSync(plan, records, cal.port, {
      calendarId: 'cal',
      overwriteShiftIds: new Set(['a']),
    });
    expect(result.results[0]!.outcome).toBe('updated');
    expect(cal.events.get('ev1')!.startDate).toBe(moved.startsAt);
  });

  it('does not re-create an event the user deleted', async () => {
    const cal = fakeCalendar();
    const s = shift('a', '2026-12-02', '08:00', '16:00');
    const { records } = await exportShifts([s], cal.port);
    cal.events.delete('ev1');
    const moved = shift('a', '2026-12-02', '09:00', '17:00');
    const plan = planSync({ shifts: [moved], records, window, buildContent: build });
    const result = await executeSync(plan, records, cal.port, { calendarId: 'cal' });
    expect(result.results[0]!.outcome).toBe('missingOnDevice');
    expect(cal.events.size).toBe(0);
    expect(result.records.a).toBeUndefined();
  });

  it('never touches events it did not create', async () => {
    const personal: DeviceEvent = {
      id: 'mine',
      calendarId: 'cal',
      title: 'Dinner',
      startDate: '2026-12-02T18:00:00Z',
      endDate: '2026-12-02T20:00:00Z',
      location: null,
      notes: null,
    };
    const cal = fakeCalendar([personal]);
    const s = shift('a', '2026-12-02', '08:00', '16:00');
    const first = await exportShifts([s], cal.port);
    const plan = planSync({
      shifts: [{ ...s, status: 'cancelled' }],
      records: first.records,
      window,
      buildContent: build,
    });
    await executeSync(plan, first.records, cal.port, { calendarId: 'cal' });
    expect(cal.events.get('mine')).toEqual(personal);
    expect(cal.calls.filter((c) => c.includes('mine'))).toEqual([]);
  });

  it('keeps going and keeps the record when one device call fails', async () => {
    const cal = fakeCalendar();
    const shifts = [
      shift('a', '2026-12-02', '08:00', '16:00'),
      shift('b', '2026-12-03', '08:00', '16:00'),
    ];
    const failing: DeviceCalendarPort = {
      ...cal.port,
      createEvent: async (id, c) => {
        if (c.startDate === shifts[0]!.startsAt) throw new Error('boom');
        return cal.port.createEvent(id, c);
      },
    };
    const { records, results } = await exportShifts(shifts, failing);
    expect(results.map((r) => r.outcome)).toEqual(['failed', 'created']);
    expect(records.a).toBeUndefined();
    expect(records.b).toBeDefined();
  });
});

it('prunes records of old shifts', () => {
  const records = {
    old: {
      shiftId: 'old',
      eventId: 'e1',
      calendarId: 'c',
      shiftStartsAt: '2026-09-01T06:00:00Z',
      fingerprint: 'x',
      exportedAt: '',
    },
    new: {
      shiftId: 'new',
      eventId: 'e2',
      calendarId: 'c',
      shiftStartsAt: '2026-12-01T06:00:00Z',
      fingerprint: 'x',
      exportedAt: '',
    },
  };
  expect(Object.keys(pruneRecords(records, '2026-10-01T00:00:00Z'))).toEqual(['new']);
});
