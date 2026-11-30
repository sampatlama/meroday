import type { DateKey } from '@/shared/utils/datetime';

/**
 * Scheduling domain types, mirroring the database: instants are UTC ISO strings
 * (Postgres `timestamptz`) interpreted in the location's timezone (Europe/Vienna).
 */
export type ShiftStatus = 'scheduled' | 'cancelled';
export type ScheduleStatus = 'draft' | 'published' | 'archived';

export interface ShiftBreak {
  id?: string;
  /** UTC ISO-8601 instant. */
  startsAt: string;
  /** UTC ISO-8601 instant. */
  endsAt: string;
  /** Paid breaks count as working time; unpaid breaks do not. */
  isPaid: boolean;
}

export interface Shift {
  id: string;
  scheduleId: string;
  businessId: string;
  locationId: string;
  /** null = open (unassigned) shift. */
  membershipId: string | null;
  positionId: string | null;
  /** UTC ISO-8601 instant. */
  startsAt: string;
  /** UTC ISO-8601 instant. Must be after `startsAt`; may be on the next day (overnight). */
  endsAt: string;
  notes: string | null;
  status: ShiftStatus;
  breaks: ShiftBreak[];
}

export interface Schedule {
  id: string;
  businessId: string;
  locationId: string;
  /** Local Monday of the week. */
  weekStart: DateKey;
  status: ScheduleStatus;
  publishedAt: string | null;
  publishedBy: string | null;
}

/** The minimum a calculation needs: times and breaks. */
export type TimedShift = Pick<Shift, 'startsAt' | 'endsAt' | 'breaks'>;
