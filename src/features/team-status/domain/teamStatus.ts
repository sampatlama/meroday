import type { MembershipRole } from '@/features/businesses/domain/access';
import { addDays, toDateKey, zonedTimeToUtc } from '@/shared/utils/datetime';

/**
 * Live Team status, derived purely from released shifts and the current time.
 * Nothing here is stored: the same input always yields the same status, so the UI only
 * needs to re-run it when the clock crosses a boundary or the shifts change.
 *
 * - working:  a shift with start <= now < end
 * - upcoming: not working, next shift starts later on the same local day (business timezone)
 * - off:      everything else; the next shift (if any) is still shown
 */
export type TeamStatus = 'working' | 'upcoming' | 'off';

export interface TeamBreak {
  startsAt: string;
  endsAt: string;
}

export interface TeamShift {
  id: string;
  startsAt: string;
  endsAt: string;
  locationName: string;
  breaks: TeamBreak[];
}

export interface TeamMember {
  membershipId: string;
  /** Null when the member has not set a display name. */
  fullName: string | null;
  role: MembershipRole;
  avatarPath: string | null;
  /** Current and/or next released shifts, as returned by the server (at most a few). */
  shifts: TeamShift[];
}

export interface TeamMemberStatus extends TeamMember {
  status: TeamStatus;
  currentShift: TeamShift | null;
  nextShift: TeamShift | null;
  /** End of the scheduled break in progress, when the current shift has one right now. */
  onBreakUntil: string | null;
}

export interface TeamOverview {
  working: TeamMemberStatus[];
  upcoming: TeamMemberStatus[];
  off: TeamMemberStatus[];
  total: number;
}

const within = (startsAt: string, endsAt: string, t: number) =>
  Date.parse(startsAt) <= t && t < Date.parse(endsAt);

export function memberStatus(member: TeamMember, now: Date, timeZone: string): TeamMemberStatus {
  const t = now.getTime();
  const shifts = [...member.shifts].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const currentShift = shifts.find((s) => within(s.startsAt, s.endsAt, t)) ?? null;
  const nextShift = shifts.find((s) => Date.parse(s.startsAt) > t) ?? null;
  const onBreak = currentShift?.breaks.find((b) => within(b.startsAt, b.endsAt, t)) ?? null;

  let status: TeamStatus = 'off';
  if (currentShift) status = 'working';
  else if (
    nextShift &&
    toDateKey(new Date(nextShift.startsAt), timeZone) === toDateKey(now, timeZone)
  )
    status = 'upcoming';

  return { ...member, status, currentShift, nextShift, onBreakUntil: onBreak?.endsAt ?? null };
}

const byName = (a: TeamMember, b: TeamMember) =>
  (a.fullName ?? '').localeCompare(b.fullName ?? '') ||
  a.membershipId.localeCompare(b.membershipId);

/** Groups every member exactly once. Working: ends soonest first; upcoming: starts soonest first. */
export function buildTeamOverview(
  members: readonly TeamMember[],
  now: Date,
  timeZone: string,
): TeamOverview {
  const all = members.map((m) => memberStatus(m, now, timeZone));
  const at = (iso: string | undefined) => (iso ? Date.parse(iso) : Number.POSITIVE_INFINITY);
  return {
    working: all
      .filter((m) => m.status === 'working')
      .sort((a, b) => at(a.currentShift?.endsAt) - at(b.currentShift?.endsAt) || byName(a, b)),
    upcoming: all
      .filter((m) => m.status === 'upcoming')
      .sort((a, b) => at(a.nextShift?.startsAt) - at(b.nextShift?.startsAt) || byName(a, b)),
    off: all.filter((m) => m.status === 'off').sort(byName),
    total: all.length,
  };
}

/**
 * The next instant at which any status can change without a database event: a shift or
 * break starting or ending, or local midnight (an "off" member whose next shift is tomorrow
 * becomes "upcoming"). Null only when there is nothing to wait for.
 */
export function nextStatusChange(
  members: readonly TeamMember[],
  now: Date,
  timeZone: string,
): Date | null {
  const t = now.getTime();
  let next = zonedTimeToUtc(addDays(toDateKey(now, timeZone), 1), '00:00', timeZone).getTime();
  for (const m of members) {
    for (const s of m.shifts) {
      for (const iso of [
        s.startsAt,
        s.endsAt,
        ...s.breaks.flatMap((b) => [b.startsAt, b.endsAt]),
      ]) {
        const at = Date.parse(iso);
        if (at > t && at < next) next = at;
      }
    }
  }
  return Number.isFinite(next) ? new Date(next) : null;
}

/** Elapsed share of a shift at `now`, from 0 (not started) to 1 (finished). */
export function shiftProgress(shift: Pick<TeamShift, 'startsAt' | 'endsAt'>, now: Date): number {
  const start = Date.parse(shift.startsAt);
  const span = Date.parse(shift.endsAt) - start;
  if (!(span > 0)) return 1;
  return Math.min(1, Math.max(0, (now.getTime() - start) / span));
}

/** Whole local days from `now` to `instant` in the business timezone (0 = today, 1 = tomorrow). */
export function dayDistance(instant: Date, now: Date, timeZone: string): number {
  const a = toDateKey(now, timeZone);
  const b = toDateKey(instant, timeZone);
  const ms = Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}
