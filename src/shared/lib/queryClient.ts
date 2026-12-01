import { QueryClient } from '@tanstack/react-query';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: 1,
      },
      mutations: {
        retry: 0,
      },
    },
  });
}

/** Query keys in one place so invalidation stays consistent. */
export const queryKeys = {
  memberships: (userId: string) => ['memberships', userId] as const,
  locations: (businessIds: readonly string[]) => ['locations', [...businessIds].sort()] as const,
  allLocations: ['locations'] as const,
  business: (businessId: string) => ['business', businessId] as const,
  profile: (userId: string) => ['profile', userId] as const,
  team: (businessId: string) => ['team', businessId] as const,
  invitations: (businessId: string) => ['invitations', businessId] as const,
  invitationPreview: (token: string) => ['invitationPreview', token] as const,
  schedule: (locationId: string, weekStart: string) => ['schedule', locationId, weekStart] as const,
  shifts: (businessId: string, from: string, to: string) =>
    ['shifts', businessId, from, to] as const,
  allShifts: ['shifts'] as const,
  allSchedules: ['schedule'] as const,
  rosterMembers: (businessId: string) => ['rosterMembers', businessId] as const,
  catalog: (businessId: string) => ['catalog', businessId] as const,
  shift: (shiftId: string) => ['shifts', 'byId', shiftId] as const,
  scheduleChanges: (businessId: string) => ['scheduleChanges', businessId] as const,
};
