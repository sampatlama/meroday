import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { useActiveMembership } from '@/features/auth/hooks/useAppAccess';
import { queryKeys } from '@/shared/lib/queryClient';
import { requireSupabase } from '@/shared/lib/supabase';

import { fetchScheduleNotifications, fetchShiftById } from '../api/scheduleApi';
import { toScheduleChanges } from '../domain/scheduleChanges';

/** One of the employee's shifts (null when missing or no longer visible). */
export function useShift(shiftId: string) {
  return useQuery({
    queryKey: queryKeys.shift(shiftId),
    queryFn: () => fetchShiftById(requireSupabase(), shiftId),
    enabled: Boolean(shiftId),
  });
}

/** Recent changes to the employee's schedule, newest first. */
export function useScheduleChanges(limit = 20) {
  const membership = useActiveMembership();
  const businessId = membership?.businessId ?? '';
  const query = useQuery({
    queryKey: queryKeys.scheduleChanges(businessId),
    queryFn: () => fetchScheduleNotifications(requireSupabase(), businessId, limit),
    enabled: Boolean(businessId),
  });
  const data = useMemo(
    () => (query.data ? toScheduleChanges(query.data, membership?.id ?? null) : undefined),
    [query.data, membership?.id],
  );
  return { ...query, data };
}
