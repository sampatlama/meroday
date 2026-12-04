import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import { fetchLocations } from '@/features/businesses/api/businessApi';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';
import { zonedTimeToUtc, type DateKey } from '@/shared/utils/datetime';

import {
  fetchCatalog,
  fetchMyShiftOverlaps,
  fetchRosterMembers,
  fetchShiftsInRange,
} from '../api/scheduleApi';
import type { Shift } from '../domain/types';

/**
 * Shifts of the active business that start between two local days (inclusive start,
 * exclusive end). What is returned depends on RLS: managers get their locations,
 * employees only their own shifts of published schedules.
 */
export function useShiftsBetween(
  fromDay: DateKey,
  toDayExclusive: DateKey,
  options?: { ownOnly?: boolean },
) {
  const membership = useActiveMembership();
  const businessId = membership?.businessId ?? '';
  const fromIso = useMemo(() => zonedTimeToUtc(fromDay, '00:00').toISOString(), [fromDay]);
  const toIso = useMemo(
    () => zonedTimeToUtc(toDayExclusive, '00:00').toISOString(),
    [toDayExclusive],
  );

  const query = useQuery({
    queryKey: queryKeys.shifts(businessId, fromIso, toIso),
    queryFn: () => fetchShiftsInRange(requireSupabase(), businessId, fromIso, toIso),
    enabled: Boolean(businessId),
  });

  const data = useMemo<Shift[] | undefined>(() => {
    if (!query.data) return undefined;
    return options?.ownOnly
      ? query.data.filter((s) => s.membershipId === membership?.id)
      : query.data;
  }, [query.data, options?.ownOnly, membership?.id]);

  return { ...query, data };
}

/** Colleagues overlapping the employee's own shifts that start between two local days. */
export function useMyShiftOverlaps(fromDay: DateKey, toDayExclusive: DateKey) {
  const businessId = useActiveMembership()?.businessId ?? '';
  const fromIso = zonedTimeToUtc(fromDay, '00:00').toISOString();
  const toIso = zonedTimeToUtc(toDayExclusive, '00:00').toISOString();
  return useQuery({
    queryKey: queryKeys.shiftOverlaps(businessId, fromIso, toIso),
    queryFn: () => fetchMyShiftOverlaps(requireSupabase(), businessId, fromIso, toIso),
    enabled: Boolean(businessId),
  });
}

/** Names for ids shown on shift cards (positions, locations and, for managers, people). */
export function useShiftLabels() {
  const membership = useActiveMembership();
  const businessId = membership?.businessId ?? '';
  const isManager = membership?.role === 'owner' || membership?.role === 'manager';

  const catalog = useQuery({
    queryKey: queryKeys.catalog(businessId),
    queryFn: () => fetchCatalog(requireSupabase(), businessId),
    enabled: Boolean(businessId),
  });
  const locations = useQuery({
    queryKey: queryKeys.locations([businessId]),
    queryFn: () => fetchLocations(requireSupabase(), [businessId]),
    enabled: Boolean(businessId),
  });
  const members = useQuery({
    queryKey: queryKeys.rosterMembers(businessId),
    queryFn: () => fetchRosterMembers(requireSupabase(), businessId),
    enabled: Boolean(businessId) && isManager,
  });

  return useMemo(() => {
    const positions = new Map((catalog.data?.positions ?? []).map((p) => [p.id, p.name]));
    const places = new Map((locations.data ?? []).map((l) => [l.id, l.name]));
    const people = new Map((members.data ?? []).map((m) => [m.membershipId, m.name]));
    return {
      position: (id: string | null) => (id ? positions.get(id) : undefined),
      location: (id: string) => places.get(id),
      person: (id: string | null) => (id ? people.get(id) : undefined),
      teamSize: (members.data ?? []).filter((m) => m.role !== 'owner').length,
      /** Positions and locations are loaded (names are final). */
      ready: catalog.isSuccess && locations.isSuccess,
    };
  }, [catalog.data, catalog.isSuccess, locations.data, locations.isSuccess, members.data]);
}
