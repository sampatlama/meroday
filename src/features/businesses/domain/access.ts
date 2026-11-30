/**
 * Decides which experience a signed-in user gets, purely from server data.
 *
 * The inputs are rows returned by Supabase under Row Level Security, so a user can only
 * ever see memberships that really belong to them. Nothing here trusts client-provided
 * role information; the backend re-checks every action anyway.
 */
export type MembershipRole = 'owner' | 'manager' | 'employee';

export interface MembershipSummary {
  id: string;
  role: MembershipRole;
  businessId: string;
  businessName: string;
  timezone: string;
  locationId: string | null;
  locationName: string | null;
}

export type Experience = 'manager' | 'employee';

export type AccessDecision =
  | { kind: 'noBusiness' }
  | { kind: 'needsLocation'; membership: MembershipSummary }
  | { kind: 'ready'; membership: MembershipSummary; experience: Experience };

export function experienceFor(role: MembershipRole): Experience {
  return role === 'employee' ? 'employee' : 'manager';
}

/** Picks the active membership: the preferred business if still valid, else the first one. */
export function pickActiveMembership(
  memberships: readonly MembershipSummary[],
  preferredBusinessId: string | null,
): MembershipSummary | null {
  if (memberships.length === 0) return null;
  return (
    memberships.find((m) => m.businessId === preferredBusinessId) ??
    // Stable default: businesses the user owns first, then by name.
    [...memberships].sort(
      (a, b) =>
        Number(b.role === 'owner') - Number(a.role === 'owner') ||
        a.businessName.localeCompare(b.businessName),
    )[0] ??
    null
  );
}

export function decideAccess(
  memberships: readonly MembershipSummary[],
  preferredBusinessId: string | null,
  locationCountByBusiness: ReadonlyMap<string, number>,
): AccessDecision {
  const membership = pickActiveMembership(memberships, preferredBusinessId);
  if (!membership) return { kind: 'noBusiness' };
  // An owner whose business has no location yet has not finished onboarding.
  if (
    membership.role === 'owner' &&
    (locationCountByBusiness.get(membership.businessId) ?? 0) === 0
  ) {
    return { kind: 'needsLocation', membership };
  }
  return { kind: 'ready', membership, experience: experienceFor(membership.role) };
}
