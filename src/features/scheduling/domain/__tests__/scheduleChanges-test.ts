import { timesChanged, toScheduleChange, toScheduleChanges } from '../scheduleChanges';

const record = (type: string, data: unknown, createdAt = '2026-12-01T10:00:00Z') => ({
  id: `${type}-${createdAt}`,
  type,
  createdAt,
  readAt: null,
  data,
});

const times = (start: string, end: string, membership: string | null = 'me') => ({
  starts_at: start,
  ends_at: end,
  membership_id: membership,
  status: 'scheduled',
});

describe('toScheduleChange', () => {
  it('reads a published schedule', () => {
    const change = toScheduleChange(
      record('schedule_published', {
        schedule_id: 's',
        location_id: 'l',
        week_start: '2026-11-30',
      }),
      'me',
    );
    expect(change).toMatchObject({ kind: 'published', weekStart: '2026-11-30', read: false });
  });

  it('reads a moved shift with previous times', () => {
    const change = toScheduleChange(
      record('shift_updated', {
        shift_id: 'x',
        change: 'updated',
        old: times('2026-12-02T07:00:00Z', '2026-12-02T15:00:00Z'),
        new: times('2026-12-02T08:00:00Z', '2026-12-02T16:00:00Z'),
      }),
      'me',
    )!;
    expect(change).toMatchObject({
      kind: 'updated',
      shiftId: 'x',
      startsAt: '2026-12-02T08:00:00Z',
      previousStartsAt: '2026-12-02T07:00:00Z',
    });
    expect(timesChanged(change)).toBe(true);
  });

  it('treats a notes-only update as unchanged times', () => {
    const t = times('2026-12-02T07:00:00Z', '2026-12-02T15:00:00Z');
    const change = toScheduleChange(
      record('shift_updated', { shift_id: 'x', change: 'updated', old: t, new: t }),
      'me',
    )!;
    expect(timesChanged(change)).toBe(false);
  });

  it('distinguishes assigned to me from taken away from me', () => {
    const data = (to: string) => ({
      shift_id: 'x',
      change: 'reassigned',
      old: times('2026-12-02T07:00:00Z', '2026-12-02T15:00:00Z', 'other'),
      new: times('2026-12-02T07:00:00Z', '2026-12-02T15:00:00Z', to),
    });
    expect(toScheduleChange(record('shift_updated', data('me')), 'me')!.kind).toBe('assigned');
    expect(toScheduleChange(record('shift_updated', data('other')), 'me')!.kind).toBe('unassigned');
    // Since push notifications, removals are stored with their own type.
    expect(toScheduleChange(record('shift_cancelled', data('other')), 'me')!.kind).toBe(
      'unassigned',
    );
  });

  it('reads cancellations stored as shift_cancelled', () => {
    const t = times('2026-12-02T07:00:00Z', '2026-12-02T15:00:00Z');
    expect(
      toScheduleChange(
        record('shift_cancelled', { shift_id: 'x', change: 'cancelled', old: t, new: t }),
        'me',
      )!.kind,
    ).toBe('cancelled');
  });

  it('ignores unrelated or malformed notifications', () => {
    expect(toScheduleChange(record('invitation', {}), 'me')).toBeNull();
    expect(toScheduleChange(record('shift_updated', { change: 'exploded' }), 'me')).toBeNull();
    expect(toScheduleChange(record('schedule_published', null), 'me')).toBeNull();
  });
});

it('sorts changes newest first', () => {
  const changes = toScheduleChanges(
    [
      record('schedule_published', { week_start: '2026-11-30' }, '2026-12-01T08:00:00Z'),
      record(
        'shift_updated',
        { shift_id: 'x', change: 'cancelled', old: null, new: times('a', 'b') },
        '2026-12-01T09:00:00Z',
      ),
      record('general', {}, '2026-12-01T10:00:00Z'),
    ],
    'me',
  );
  expect(changes.map((c) => c.kind)).toEqual(['cancelled', 'published']);
});
