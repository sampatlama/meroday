import { useActiveBusinessStore } from '@/features/businesses/store/activeBusinessStore';
import { usePendingInviteStore } from '@/features/invitations/store/pendingInviteStore';

/** Drops device-local state that belonged to the account that no longer exists. */
export function useAuthStoreReset() {
  return () => {
    usePendingInviteStore.getState().setToken(null);
    useActiveBusinessStore.getState().setPreferredBusiness(null);
  };
}
