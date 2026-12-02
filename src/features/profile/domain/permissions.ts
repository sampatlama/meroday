import type { MembershipRole } from '@/features/businesses/domain/access';

/**
 * UI-side mirror of the database rules in
 * `supabase/migrations/20261208090000_profile_account_settings.sql`.
 * These only decide which controls to show; the database enforces every rule again.
 */
export interface MemberRef {
  membershipId: string;
  role: MembershipRole;
  locationId: string | null;
}

/**
 * Owners and managers edit their own display name. Employees choose it while registering or
 * accepting their invitation; afterwards only their business can change it.
 * `null` = not yet in a business (still registering).
 */
export function canEditOwnName(role: MembershipRole | null): boolean {
  return role !== 'employee';
}

/**
 * Owner → managers and employees of the business. Manager → employees in their location
 * scope (no location = all locations). Never owners, never oneself.
 */
export function canRenameMember(actor: MemberRef, target: MemberRef): boolean {
  if (actor.membershipId === target.membershipId) return false;
  if (actor.role === 'owner') return target.role === 'manager' || target.role === 'employee';
  if (actor.role === 'manager') {
    return (
      target.role === 'employee' &&
      (actor.locationId === null || actor.locationId === target.locationId)
    );
  }
  return false;
}

/** Who reviews correction requests (the database narrows this to members in scope). */
export function canReviewChangeRequests(role: MembershipRole): boolean {
  return role === 'owner' || role === 'manager';
}

/** Fields a member can ask to have corrected. Must match the database CHECK constraint. */
export const CHANGE_REQUEST_FIELDS = [
  'full_name',
  'phone',
  'department',
  'position',
  'location',
  'employment_type',
  'contract',
  'start_date',
  'other',
] as const;
export type ChangeRequestField = (typeof CHANGE_REQUEST_FIELDS)[number];
