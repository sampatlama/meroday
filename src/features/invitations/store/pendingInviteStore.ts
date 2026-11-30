import { create } from 'zustand';

import { persistedValue } from '@/shared/lib/persistedValue';

const stored = persistedValue('meroday.pendingInvite');

interface AcceptedInvitation {
  token: string;
  businessName: string;
}

interface PendingInviteState {
  /** Invite token opened before the user was signed in; resumed after sign-in/sign-up. */
  token: string | null;
  hydrated: boolean;
  /**
   * The invitation accepted in this app session. Kept outside the screen because accepting
   * changes the user's access, which re-mounts routes and would lose component state.
   */
  accepted: AcceptedInvitation | null;
  setToken: (token: string | null) => void;
  setAccepted: (accepted: AcceptedInvitation | null) => void;
  hydrate: () => Promise<void>;
}

export const usePendingInviteStore = create<PendingInviteState>((set) => ({
  token: null,
  hydrated: false,
  accepted: null,
  setToken: (token) => {
    set({ token });
    void stored.save(token);
  },
  setAccepted: (accepted) => set({ accepted }),
  hydrate: async () => {
    set({ token: await stored.load(), hydrated: true });
  },
}));
