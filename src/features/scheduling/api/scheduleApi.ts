import type { RosterDepartment, RosterMember } from '@/features/scheduling/domain/roster';
import type { AppSupabaseClient } from '@/shared/lib/supabase';
import type { DateKey } from '@/shared/utils/datetime';

import type { NotificationRecord } from '../domain/scheduleChanges';
import type { ShiftOverlap } from '../domain/teamOverlap';
import type { Schedule, Shift, ShiftBreak } from '../domain/types';

/**
 * Scheduling data access. Every read is filtered by RLS (managers see their locations,
 * employees only their own released shifts) and every write is re-validated by the
 * database (constraints, triggers, save_shift / publish_schedule).
 */

export interface ScheduleWithPublisher extends Schedule {
  publishedByName: string | null;
}

const SCHEDULE_COLUMNS =
  'id, business_id, location_id, week_start, status, published_at, published_by, publisher:profiles!schedules_published_by_fkey(full_name)';

type ScheduleRow = {
  id: string;
  business_id: string;
  location_id: string;
  week_start: string;
  status: Schedule['status'];
  published_at: string | null;
  published_by: string | null;
  publisher: { full_name: string } | null;
};

function mapSchedule(row: ScheduleRow): ScheduleWithPublisher {
  return {
    id: row.id,
    businessId: row.business_id,
    locationId: row.location_id,
    weekStart: row.week_start,
    status: row.status,
    publishedAt: row.published_at,
    publishedBy: row.published_by,
    publishedByName: row.publisher?.full_name || null,
  };
}

export async function fetchSchedule(
  client: AppSupabaseClient,
  locationId: string,
  weekStart: DateKey,
): Promise<ScheduleWithPublisher | null> {
  const { data, error } = await client
    .from('schedules')
    .select(SCHEDULE_COLUMNS)
    .eq('location_id', locationId)
    .eq('week_start', weekStart)
    .maybeSingle();
  if (error) throw error;
  return data ? mapSchedule(data as unknown as ScheduleRow) : null;
}

/** Creates the (draft) schedule for a location and week. */
export async function createSchedule(
  client: AppSupabaseClient,
  businessId: string,
  locationId: string,
  weekStart: DateKey,
): Promise<ScheduleWithPublisher> {
  const { data, error } = await client
    .from('schedules')
    .insert({ business_id: businessId, location_id: locationId, week_start: weekStart })
    .select(SCHEDULE_COLUMNS)
    .single();
  if (error) throw error;
  return mapSchedule(data as unknown as ScheduleRow);
}

const SHIFT_COLUMNS =
  'id, schedule_id, business_id, location_id, membership_id, position_id, starts_at, ends_at, notes, status, breaks:shift_breaks(id, starts_at, ends_at, is_paid)';

type ShiftRow = {
  id: string;
  schedule_id: string;
  business_id: string;
  location_id: string;
  membership_id: string | null;
  position_id: string | null;
  starts_at: string;
  ends_at: string;
  notes: string | null;
  status: Shift['status'];
  breaks: { id: string; starts_at: string; ends_at: string; is_paid: boolean }[] | null;
};

export function mapShift(row: ShiftRow): Shift {
  return {
    id: row.id,
    scheduleId: row.schedule_id,
    businessId: row.business_id,
    locationId: row.location_id,
    membershipId: row.membership_id,
    positionId: row.position_id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    notes: row.notes,
    status: row.status,
    breaks: (row.breaks ?? [])
      .map((b) => ({ id: b.id, startsAt: b.starts_at, endsAt: b.ends_at, isPaid: b.is_paid }))
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)),
  };
}

/** Shifts visible to the caller that start within [from, to). */
export async function fetchShiftsInRange(
  client: AppSupabaseClient,
  businessId: string,
  fromIso: string,
  toIso: string,
): Promise<Shift[]> {
  const { data, error } = await client
    .from('shifts')
    .select(SHIFT_COLUMNS)
    .eq('business_id', businessId)
    .gte('starts_at', fromIso)
    .lt('starts_at', toIso)
    .order('starts_at');
  if (error) throw error;
  return ((data ?? []) as unknown as ShiftRow[]).map(mapShift);
}

/**
 * Colleagues overlapping the caller's own shifts that start within [from, to). Employees
 * cannot read colleagues' shifts under RLS; this SECURITY DEFINER RPC returns only names and
 * the overlapping time at the same location.
 */
export async function fetchMyShiftOverlaps(
  client: AppSupabaseClient,
  businessId: string,
  fromIso: string,
  toIso: string,
): Promise<ShiftOverlap[]> {
  const { data, error } = await client.rpc('get_my_shift_overlaps', {
    p_business_id: businessId,
    p_from: fromIso,
    p_to: toIso,
  });
  if (error) throw error;
  return (data ?? []).map((row) => ({
    shiftId: row.shift_id,
    membershipId: row.membership_id,
    fullName: row.full_name,
    startsAt: row.overlap_starts_at,
    endsAt: row.overlap_ends_at,
  }));
}

export interface SaveShiftInput {
  shiftId: string | null;
  scheduleId: string;
  membershipId: string | null;
  positionId: string | null;
  startsAt: string;
  endsAt: string;
  notes: string;
  breaks: ShiftBreak[];
}

/** Creates or updates a shift and replaces its breaks atomically (save_shift RPC). */
export async function saveShift(client: AppSupabaseClient, input: SaveShiftInput): Promise<string> {
  const { data, error } = await client.rpc('save_shift', {
    // Generated types mark nullable uuid args as string; null is accepted by the function.
    p_shift_id: input.shiftId as string,
    p_schedule_id: input.scheduleId,
    p_membership_id: input.membershipId as string,
    p_position_id: input.positionId as string,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
    p_notes: input.notes,
    p_breaks: input.breaks.map((b) => ({
      starts_at: b.startsAt,
      ends_at: b.endsAt,
      is_paid: b.isPaid,
    })),
  });
  if (error) throw error;
  return data;
}

/** Hard delete: only allowed for shifts in draft schedules (enforced by the database). */
export async function deleteShift(client: AppSupabaseClient, shiftId: string): Promise<void> {
  const { error } = await client.from('shifts').delete().eq('id', shiftId);
  if (error) throw error;
}

/** Cancels a shift in a published schedule; the employee is notified. */
export async function setShiftStatus(
  client: AppSupabaseClient,
  shiftId: string,
  status: Shift['status'],
): Promise<void> {
  const { error } = await client.from('shifts').update({ status }).eq('id', shiftId);
  if (error) throw error;
}

/** Validates on the server, then publishes (timestamp, publisher, notifications, audit). */
export async function publishSchedule(
  client: AppSupabaseClient,
  scheduleId: string,
): Promise<string> {
  const { data, error } = await client.rpc('publish_schedule', { p_schedule_id: scheduleId });
  if (!error) return data;
  // The response may have been lost after the server committed (network drop), or the
  // manager retried: if the schedule is in fact published, that is a success, not an error.
  const { data: current } = await client
    .from('schedules')
    .select('status, published_at')
    .eq('id', scheduleId)
    .maybeSingle();
  if (current?.status === 'published' && current.published_at) return current.published_at;
  throw error;
}

type MemberRow = {
  id: string;
  role: RosterMember['role'];
  location_id: string | null;
  profile: { full_name: string; email: string | null } | null;
  details:
    | { department_id: string | null; default_position_id: string | null }
    | { department_id: string | null; default_position_id: string | null }[]
    | null;
};

/** Active members with their department and default position. */
export async function fetchRosterMembers(
  client: AppSupabaseClient,
  businessId: string,
): Promise<RosterMember[]> {
  const { data, error } = await client
    .from('memberships')
    .select(
      'id, role, location_id, profile:profiles(full_name, email), details:employee_details(department_id, default_position_id)',
    )
    .eq('business_id', businessId)
    .eq('status', 'active');
  if (error) throw error;
  return ((data ?? []) as unknown as MemberRow[]).map((m) => {
    const details = Array.isArray(m.details) ? m.details[0] : m.details;
    return {
      membershipId: m.id,
      name: m.profile?.full_name || m.profile?.email || '—',
      role: m.role,
      departmentId: details?.department_id ?? null,
      defaultPositionId: details?.default_position_id ?? null,
      locationId: m.location_id,
    };
  });
}

export interface PositionOption {
  id: string;
  name: string;
  color: string | null;
  departmentId: string | null;
}

export interface Catalog {
  departments: RosterDepartment[];
  positions: PositionOption[];
}

export async function fetchCatalog(
  client: AppSupabaseClient,
  businessId: string,
): Promise<Catalog> {
  const [departments, positions] = await Promise.all([
    client.from('departments').select('id, name').eq('business_id', businessId).order('name'),
    client
      .from('positions')
      .select('id, name, color, department_id')
      .eq('business_id', businessId)
      .order('name'),
  ]);
  if (departments.error) throw departments.error;
  if (positions.error) throw positions.error;
  return {
    departments: departments.data ?? [],
    positions: (positions.data ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      departmentId: p.department_id,
    })),
  };
}

export async function createDepartment(
  client: AppSupabaseClient,
  businessId: string,
  name: string,
): Promise<void> {
  const { error } = await client.from('departments').insert({ business_id: businessId, name });
  if (error) throw error;
}

export async function createPosition(
  client: AppSupabaseClient,
  input: { businessId: string; name: string; departmentId: string | null; color: string | null },
): Promise<void> {
  const { error } = await client.from('positions').insert({
    business_id: input.businessId,
    name: input.name,
    department_id: input.departmentId,
    color: input.color,
  });
  if (error) throw error;
}

/** Sets a member's department and default position (owners; managers for employees in scope). */
export async function saveMemberAssignment(
  client: AppSupabaseClient,
  input: {
    businessId: string;
    membershipId: string;
    departmentId: string | null;
    defaultPositionId: string | null;
  },
): Promise<void> {
  // Not an upsert: ON CONFLICT DO UPDATE would also need UPDATE on the key columns,
  // which clients deliberately do not have. Update first, insert if there was no row.
  const updated = await client
    .from('employee_details')
    .update({
      department_id: input.departmentId,
      default_position_id: input.defaultPositionId,
    })
    .eq('membership_id', input.membershipId)
    .select('membership_id');
  if (updated.error) throw updated.error;
  if ((updated.data ?? []).length > 0) return;

  const { error } = await client.from('employee_details').insert({
    membership_id: input.membershipId,
    business_id: input.businessId,
    department_id: input.departmentId,
    default_position_id: input.defaultPositionId,
  });
  if (error) throw error;
}

/** One shift by id, or null if it does not exist or is not visible to the caller (RLS). */
export async function fetchShiftById(
  client: AppSupabaseClient,
  shiftId: string,
): Promise<Shift | null> {
  const { data, error } = await client
    .from('shifts')
    .select(SHIFT_COLUMNS)
    .eq('id', shiftId)
    .maybeSingle();
  if (error) throw error;
  return data ? mapShift(data as unknown as ShiftRow) : null;
}

/**
 * The caller's latest schedule notifications (RLS: recipients only see their own).
 * Interpreted by `toScheduleChanges` in the domain layer.
 */
export async function fetchScheduleNotifications(
  client: AppSupabaseClient,
  businessId: string,
  limit = 20,
): Promise<NotificationRecord[]> {
  const { data, error } = await client
    .from('notifications')
    .select('id, type, created_at, read_at, data')
    .eq('business_id', businessId)
    .in('type', ['shift_updated', 'shift_cancelled', 'schedule_published'])
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((n) => ({
    id: n.id,
    type: n.type,
    createdAt: n.created_at,
    readAt: n.read_at,
    data: n.data,
  }));
}
