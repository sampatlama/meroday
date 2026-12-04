/**
 * How colleagues' working time overlaps one of the employee's own shifts. The server returns
 * intervals already clipped to that shift, so "present at the start" and "stays to the end"
 * are read from the interval touching the shift's boundaries.
 */
export interface ShiftOverlap {
  shiftId: string;
  membershipId: string;
  /** Null when the colleague has not set a display name. */
  fullName: string | null;
  startsAt: string;
  endsAt: string;
}

/**
 * - whole:  there for the entire shift
 * - leaves: there at the start, leaves before the end
 * - joins:  arrives after the start, stays to the end
 * - within: arrives after the start and leaves before the end
 */
export type OverlapKind = 'whole' | 'leaves' | 'joins' | 'within';

export interface ColleagueOverlap extends ShiftOverlap {
  kind: OverlapKind;
  minutes: number;
  /** Position inside the employee's shift, 0..1, for the timeline bar. */
  offset: number;
  length: number;
}

/** Overlaps of one shift, ordered by when the colleague is first there, longest first. */
export function describeOverlaps(
  shift: { id: string; startsAt: string; endsAt: string },
  overlaps: readonly ShiftOverlap[],
): ColleagueOverlap[] {
  const shiftStart = Date.parse(shift.startsAt);
  const shiftEnd = Date.parse(shift.endsAt);
  const duration = shiftEnd - shiftStart;
  if (!(duration > 0)) return [];

  return overlaps
    .filter((o) => o.shiftId === shift.id)
    .flatMap((o) => {
      const start = Math.max(shiftStart, Date.parse(o.startsAt));
      const end = Math.min(shiftEnd, Date.parse(o.endsAt));
      if (!(end > start)) return [];
      const fromStart = start === shiftStart;
      const toEnd = end === shiftEnd;
      const kind: OverlapKind = fromStart
        ? toEnd
          ? 'whole'
          : 'leaves'
        : toEnd
          ? 'joins'
          : 'within';
      return [
        {
          ...o,
          startsAt: new Date(start).toISOString(),
          endsAt: new Date(end).toISOString(),
          kind,
          minutes: Math.round((end - start) / 60_000),
          offset: (start - shiftStart) / duration,
          length: (end - start) / duration,
        },
      ];
    })
    .sort(
      (a, b) =>
        Date.parse(a.startsAt) - Date.parse(b.startsAt) ||
        b.minutes - a.minutes ||
        (a.fullName ?? '').localeCompare(b.fullName ?? ''),
    );
}

/**
 * First names for compact rows, keyed by membership. Colleagues sharing a first name also get
 * their surname initial ("Maria H."). Unnamed colleagues are left out.
 */
export function shortNames(overlaps: readonly ShiftOverlap[]): Map<string, string> {
  const words = new Map<string, string[]>();
  for (const o of overlaps) {
    const parts = o.fullName?.trim().split(/\s+/);
    if (parts?.[0]) words.set(o.membershipId, parts);
  }
  const firstNames = [...words.values()].map((p) => p[0]);
  return new Map(
    [...words].map(([id, parts]) => {
      const [first = '', ...rest] = parts;
      const surname = rest[rest.length - 1];
      const shared = firstNames.filter((n) => n === first).length > 1;
      return [id, shared && surname ? `${first} ${surname[0]}.` : first];
    }),
  );
}
