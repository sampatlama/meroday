import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { requireSupabase } from '@/shared/lib/supabase';

import { createFeed, fetchFeedStatus, revokeFeed } from '../api/calendarFeed';

const KEY = ['calendarFeed'] as const;

/** Feed link state. The secret exists only in `token`, right after creating, never afterwards. */
export function useCalendarFeed() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);

  const status = useQuery({ queryKey: KEY, queryFn: () => fetchFeedStatus(requireSupabase()) });
  const create = useMutation({
    mutationFn: () => createFeed(requireSupabase()),
    onSuccess: async (secret) => {
      setToken(secret);
      await queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
  const revoke = useMutation({
    mutationFn: () => revokeFeed(requireSupabase()),
    onSuccess: async () => {
      setToken(null);
      await queryClient.invalidateQueries({ queryKey: KEY });
    },
  });

  return { status, create, revoke, token };
}
