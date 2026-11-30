import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { fetchLocations, fetchMyMemberships } from '@/features/businesses/api/businessApi';
import {
  decideAccess,
  type AccessDecision,
  type MembershipSummary,
} from '@/features/businesses/domain/access';
import { useActiveBusinessStore } from '@/features/businesses/store/activeBusinessStore';
import { queryKeys } from '@/shared/lib/queryClient';
import { supabase } from '@/shared/lib/supabase';

import { useSessionStore } from '../store/sessionStore';

export type AppAccess =
  | { kind: 'config' }
  | { kind: 'loading' }
  | { kind: 'signedOut' }
  | { kind: 'error'; error: unknown; retry: () => void }
  | (AccessDecision & { userId: string; email: string; memberships: MembershipSummary[] });

/**
 * The single source of truth for navigation. Combines the restored session with the
 * user's memberships as returned by the server under RLS. Roles are never read from the
 * session/JWT or any client state.
 */
export function useAppAccess(): AppAccess {
  const status = useSessionStore((s) => s.status);
  const session = useSessionStore((s) => s.session);
  const preferredBusinessId = useActiveBusinessStore((s) => s.preferredBusinessId);
  const hydrated = useActiveBusinessStore((s) => s.hydrated);
  const userId = session?.user.id ?? null;

  const memberships = useQuery({
    queryKey: queryKeys.memberships(userId ?? 'none'),
    queryFn: () => fetchMyMemberships(supabase!, userId!),
    enabled: Boolean(supabase && userId),
  });

  const businessIds = useMemo(
    () => (memberships.data ?? []).map((m) => m.businessId),
    [memberships.data],
  );

  const locations = useQuery({
    queryKey: queryKeys.locations(businessIds),
    queryFn: () => fetchLocations(supabase!, businessIds),
    enabled: Boolean(supabase && userId && memberships.isSuccess),
  });

  return useMemo<AppAccess>(() => {
    if (!supabase) return { kind: 'config' };
    if (status === 'initializing' || !hydrated) return { kind: 'loading' };
    if (status === 'signedOut' || !session || !userId) return { kind: 'signedOut' };
    if (memberships.isError || locations.isError) {
      return {
        kind: 'error',
        error: memberships.error ?? locations.error,
        retry: () => {
          void memberships.refetch();
          void locations.refetch();
        },
      };
    }
    if (!memberships.data || !locations.data) return { kind: 'loading' };

    const counts = new Map<string, number>();
    for (const l of locations.data) counts.set(l.businessId, (counts.get(l.businessId) ?? 0) + 1);

    return {
      ...decideAccess(memberships.data, preferredBusinessId, counts),
      userId,
      email: session.user.email ?? '',
      memberships: memberships.data,
    };
  }, [status, hydrated, session, userId, memberships, locations, preferredBusinessId]);
}

/** Convenience for screens that only render inside a ready experience. */
export function useActiveMembership(): MembershipSummary | null {
  const access = useAppAccess();
  return access.kind === 'ready' || access.kind === 'needsLocation' ? access.membership : null;
}
