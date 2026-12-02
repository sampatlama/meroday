import { useMutation, useQueryClient } from '@tanstack/react-query';

import { usePendingInviteStore } from '@/features/invitations/store/pendingInviteStore';
import { unregisterThisDevice } from '@/features/notifications';
import { requireSupabase } from '@/shared/lib/supabase';

import { signOut, signOutSessions } from '../api/authApi';

/**
 * Signs out: unregisters this device from push, revokes the session and drops all cached
 * server data of the previous user.
 */
export function useSignOut() {
  const queryClient = useQueryClient();
  return useMutation({
    /** 'local' = this device only (default); 'global' = every device, including this one. */
    mutationFn: async (scope: 'local' | 'global' | void) => {
      const client = requireSupabase();
      // Stop pushes for this account on this device while the session is still valid.
      await unregisterThisDevice(client);
      if (scope === 'global') await signOutSessions(client, 'global');
      else await signOut(client);
    },
    onSuccess: () => {
      queryClient.clear();
      usePendingInviteStore.getState().setToken(null);
    },
  });
}
