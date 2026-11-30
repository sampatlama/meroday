import { create } from 'zustand';

import { persistedValue } from '@/shared/lib/persistedValue';

const stored = persistedValue('meroday.activeBusinessId');

interface ActiveBusinessState {
  /** The business the user last chose. Only a preference; validated against memberships. */
  preferredBusinessId: string | null;
  hydrated: boolean;
  setPreferredBusiness: (businessId: string | null) => void;
  hydrate: () => Promise<void>;
}

export const useActiveBusinessStore = create<ActiveBusinessState>((set) => ({
  preferredBusinessId: null,
  hydrated: false,
  setPreferredBusiness: (businessId) => {
    set({ preferredBusinessId: businessId });
    void stored.save(businessId);
  },
  hydrate: async () => {
    const value = await stored.load();
    set({ preferredBusinessId: value, hydrated: true });
  },
}));
