/**
 * Display rules for invitations. The database stores pending / accepted / revoked; "expired"
 * is a pending invitation past its expiry. Every rule is enforced again by the database.
 */
export type InvitationDisplayStatus = 'pending' | 'accepted' | 'expired' | 'revoked';

export function invitationDisplayStatus(
  invitation: { status: 'pending' | 'accepted' | 'revoked'; expiresAt: string },
  now: Date = new Date(),
): InvitationDisplayStatus {
  if (invitation.status !== 'pending') return invitation.status;
  return new Date(invitation.expiresAt).getTime() <= now.getTime() ? 'expired' : 'pending';
}

/** Whole hours and minutes left, or null once expired. */
export function timeRemaining(
  expiresAt: string,
  now: Date = new Date(),
): { hours: number; minutes: number } | null {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  if (!(ms > 0)) return null;
  const totalMinutes = Math.ceil(ms / 60_000);
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

/** What `preview_invitation` says about a token. */
export type InvitationState = 'valid' | 'expired' | 'revoked' | 'used' | 'not_found';

const STATES: readonly InvitationState[] = ['valid', 'expired', 'revoked', 'used', 'not_found'];

export function parseInvitationState(value: string | null | undefined): InvitationState {
  return STATES.includes(value as InvitationState) ? (value as InvitationState) : 'not_found';
}

export type InvitationFilter = 'all' | InvitationDisplayStatus;

export function filterInvitations<
  T extends { status: 'pending' | 'accepted' | 'revoked'; expiresAt: string },
>(rows: readonly T[], filter: InvitationFilter, now: Date = new Date()): T[] {
  if (filter === 'all') return [...rows];
  return rows.filter((row) => invitationDisplayStatus(row, now) === filter);
}
