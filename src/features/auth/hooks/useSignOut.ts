import { useMutation, useQueryClient } from '@tanstack/react-query';

import { usePendingInviteStore } from '@/features/invitations/store/pendingInviteStore';
import { requireSupabase } from '@/shared/lib/supabase';

import { signOut } from '../api/authApi';

/** Signs out and drops all cached server data of the previous user. */
export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => signOut(requireSupabase()),
    onSuccess: () => {
      queryClient.clear();
      usePendingInviteStore.getState().setToken(null);
    },
  });
}
