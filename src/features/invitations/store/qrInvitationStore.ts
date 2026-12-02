import { create } from 'zustand';

/**
 * The QR invitation just created on this device. The raw token exists only here, in memory:
 * the database stores its hash, so the code can't be shown again after a reload. That is
 * deliberate; the manager creates a new one instead.
 */
export interface CreatedQrInvitation {
  invitationId: string;
  token: string;
  expiresAt: string;
  businessId: string;
  businessName: string;
  locationId: string | null;
  locationName: string | null;
}

interface QrInvitationState {
  current: CreatedQrInvitation | null;
  set: (invitation: CreatedQrInvitation | null) => void;
}

export const useQrInvitationStore = create<QrInvitationState>((set) => ({
  current: null,
  set: (current) => set({ current }),
}));
