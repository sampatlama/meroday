import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { addDays, weekDays, zonedTimeToUtc, type DateKey } from '@/shared/utils/datetime';

import {
  fetchCatalog,
  fetchRosterMembers,
  fetchSchedule,
  fetchShiftsInRange,
} from '../api/scheduleApi';
import { buildRoster } from '../domain/roster';
import { validateSchedule } from '../domain/validation';

/**
 * Everything the weekly roster needs for one location and week:
 * the schedule, its shifts, shifts of the surrounding days (for rest-period and
 * cross-location overlap checks), team members and the department/position catalogue.
 */
export function useRosterWeek(params: {
  businessId: string;
  locationId: string | null;
  weekStart: DateKey;
}) {
  const { businessId, locationId, weekStart } = params;
  const days = useMemo(() => weekDays(weekStart), [weekStart]);
  // One extra day on each side catches rest periods across week boundaries.
  const fromIso = useMemo(
    () => zonedTimeToUtc(addDays(weekStart, -1), '00:00').toISOString(),
    [weekStart],
  );
  const toIso = useMemo(
    () => zonedTimeToUtc(addDays(weekStart, 8), '00:00').toISOString(),
    [weekStart],
  );
  const enabled = Boolean(businessId && locationId);

  const schedule = useQuery({
    queryKey: queryKeys.schedule(locationId ?? 'none', weekStart),
    queryFn: () => fetchSchedule(requireSupabase(), locationId!, weekStart),
    enabled,
  });
  const shifts = useQuery({
    queryKey: queryKeys.shifts(businessId, fromIso, toIso),
    queryFn: () => fetchShiftsInRange(requireSupabase(), businessId, fromIso, toIso),
    enabled,
  });
  const members = useQuery({
    queryKey: queryKeys.rosterMembers(businessId),
    queryFn: () => fetchRosterMembers(requireSupabase(), businessId),
    enabled: Boolean(businessId),
  });
  const catalog = useQuery({
    queryKey: queryKeys.catalog(businessId),
    queryFn: () => fetchCatalog(requireSupabase(), businessId),
    enabled: Boolean(businessId),
  });

  const derived = useMemo(() => {
    if (!shifts.data || !members.data || !catalog.data || schedule.data === undefined) return null;
    const scheduleId = schedule.data?.id ?? null;
    const weekShifts = scheduleId ? shifts.data.filter((s) => s.scheduleId === scheduleId) : [];
    const context = shifts.data.filter((s) => s.scheduleId !== scheduleId);
    // Rows: owners are only shown when they have shifts; managers/employees of this location
    // (or without a home location) are always listed.
    const rowMembers = members.data.filter(
      (m) => m.role !== 'owner' && (m.locationId === null || m.locationId === locationId),
    );
    return {
      weekShifts,
      context,
      roster: buildRoster(rowMembers, members.data, catalog.data.departments, weekShifts, days),
      issues: validateSchedule(weekShifts, weekStart, context),
    };
  }, [shifts.data, members.data, catalog.data, schedule.data, days, weekStart, locationId]);

  const queries = [schedule, shifts, members, catalog];
  return {
    days,
    schedule: schedule.data ?? null,
    members: members.data ?? [],
    catalog: catalog.data ?? { departments: [], positions: [] },
    data: derived,
    isPending: enabled && queries.some((q) => q.isPending),
    error: queries.find((q) => q.isError)?.error ?? null,
    refetch: () => queries.forEach((q) => void q.refetch()),
  };
}
