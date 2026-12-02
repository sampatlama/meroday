import type { AppSupabaseClient } from '@/shared/lib/supabase';

import { parseInvitationState, type InvitationState } from '../domain/invitationStatus';

/**
 * Invitation data access. All rules (who may invite whom, where, expiry, single use,
 * email binding) are enforced by the database functions; the client only passes input.
 */
export type InvitableRole = 'manager' | 'employee';

export interface CreatedInvitation {
  invitationId: string;
  token: string;
  expiresAt: string;
}

export async function createInvitation(
  client: AppSupabaseClient,
  input: { businessId: string; email: string; role: InvitableRole; locationId: string | null },
): Promise<CreatedInvitation> {
  const { data, error } = await client
    .rpc('create_invitation', {
      p_business_id: input.businessId,
      p_email: input.email,
      p_role: input.role,
      // Generated types mark this as optional (default null).
      ...(input.locationId ? { p_location_id: input.locationId } : {}),
    })
    .single();
  if (error) throw error;
  return { invitationId: data.invitation_id, token: data.token, expiresAt: data.expires_at };
}

/**
 * QR / link invitation: employee only, single use, valid 24 hours. The token is returned
 * once and only its hash is stored, so the QR code can be shown only right after creation.
 */
export async function createLinkInvitation(
  client: AppSupabaseClient,
  input: { businessId: string; locationId: string | null },
): Promise<CreatedInvitation> {
  const { data, error } = await client
    .rpc('create_link_invitation', {
      p_business_id: input.businessId,
      ...(input.locationId ? { p_location_id: input.locationId } : {}),
    })
    .single();
  if (error) throw error;
  return { invitationId: data.invitation_id, token: data.token, expiresAt: data.expires_at };
}

export type InvitationKind = 'email' | 'link';

export interface InvitationInspection {
  state: InvitationState;
  kind: InvitationKind | null;
  /** Business details are only returned while the invitation is usable. */
  businessName: string | null;
  locationName: string | null;
  role: 'owner' | 'manager' | 'employee' | null;
  email: string | null;
  expiresAt: string | null;
}

/** Public: says whether a token is usable and, if not, why (expired, revoked, used…). */
export async function inspectInvitation(
  client: AppSupabaseClient,
  token: string,
): Promise<InvitationInspection> {
  const { data, error } = await client.rpc('preview_invitation', { p_token: token });
  if (error) throw error;
  // Generated types mark every column as non-null; the function returns NULLs for dead tokens.
  const row = data?.[0] as
    | {
        state: string;
        kind: InvitationKind | null;
        business_name: string | null;
        location_name: string | null;
        role: 'owner' | 'manager' | 'employee' | null;
        email: string | null;
        expires_at: string | null;
      }
    | undefined;
  return {
    state: parseInvitationState(row?.state),
    kind: row?.kind ?? null,
    businessName: row?.business_name ?? null,
    locationName: row?.location_name ?? null,
    role: row?.role ?? null,
    email: row?.email ?? null,
    expiresAt: row?.expires_at ?? null,
  };
}

export interface InvitationPreview {
  businessName: string;
  locationName: string | null;
  role: 'owner' | 'manager' | 'employee';
  email: string;
  expiresAt: string;
}

/** Returns null when the token is unknown, used, revoked or expired. */
export async function previewInvitation(
  client: AppSupabaseClient,
  token: string,
): Promise<InvitationPreview | null> {
  const { data, error } = await client.rpc('get_invitation', { p_token: token });
  if (error) throw error;
  const row = data?.[0];
  if (!row) return null;
  return {
    businessName: row.business_name,
    locationName: row.location_name,
    role: row.role,
    email: row.email,
    expiresAt: row.expires_at,
  };
}

/**
 * Returns the new (or reactivated) membership id. `fullName` is the name the invitee chooses
 * while joining; employees cannot change it themselves afterwards.
 */
export async function acceptInvitation(
  client: AppSupabaseClient,
  token: string,
  fullName?: string,
): Promise<string> {
  const { data, error } = await client.rpc('accept_invitation', {
    p_token: token,
    ...(fullName ? { p_full_name: fullName } : {}),
  });
  if (error) throw error;
  return data;
}

export async function revokeInvitation(
  client: AppSupabaseClient,
  invitationId: string,
): Promise<void> {
  const { error } = await client.rpc('revoke_invitation', { p_invitation_id: invitationId });
  if (error) throw error;
}

export interface InvitationRow {
  id: string;
  kind: InvitationKind;
  /** Null for QR / link invitations. */
  email: string | null;
  role: 'owner' | 'manager' | 'employee';
  status: 'pending' | 'accepted' | 'revoked';
  locationId: string | null;
  expiresAt: string;
}

/** Pending invitations the current user may manage (filtered by RLS). */
export async function fetchPendingInvitations(
  client: AppSupabaseClient,
  businessId: string,
): Promise<InvitationRow[]> {
  const { data, error } = await client
    // token_hash is not readable by clients, so columns must be listed explicitly.
    .from('invitations')
    .select('id, kind, email, role, status, location_id, expires_at')
    .eq('business_id', businessId)
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((i) => ({
    id: i.id,
    kind: i.kind,
    email: i.email,
    role: i.role,
    status: i.status,
    locationId: i.location_id,
    expiresAt: i.expires_at,
  }));
}

export interface ManagedInvitation extends InvitationRow {
  createdAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
  invitedBy: string | null;
  acceptedBy: string | null;
}

/**
 * Every invitation (pending, accepted, expired, revoked) the current user may manage, newest
 * first. RLS limits rows to the caller's business and, for managers, their locations.
 */
export async function fetchInvitations(
  client: AppSupabaseClient,
  businessId: string,
  limit = 200,
): Promise<ManagedInvitation[]> {
  const { data, error } = await client
    .from('invitations')
    .select(
      'id, kind, email, role, status, location_id, expires_at, created_at, accepted_at, revoked_at, invited_by, accepted_by',
    )
    .eq('business_id', businessId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((i) => ({
    id: i.id,
    kind: i.kind,
    email: i.email,
    role: i.role,
    status: i.status,
    locationId: i.location_id,
    expiresAt: i.expires_at,
    createdAt: i.created_at,
    acceptedAt: i.accepted_at,
    revokedAt: i.revoked_at,
    invitedBy: i.invited_by,
    acceptedBy: i.accepted_by,
  }));
}

export interface InvitationStatusRow {
  id: string;
  status: 'pending' | 'accepted' | 'revoked';
  expiresAt: string;
  acceptedByName: string | null;
}

/** Live status of one invitation (for the QR screen). Null when not visible to the caller. */
export async function fetchInvitationStatus(
  client: AppSupabaseClient,
  invitationId: string,
): Promise<InvitationStatusRow | null> {
  const { data, error } = await client
    .from('invitations')
    .select('id, status, expires_at, accepted_by')
    .eq('id', invitationId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  let acceptedByName: string | null = null;
  if (data.accepted_by) {
    const { data: profile } = await client
      .from('profiles')
      .select('full_name')
      .eq('id', data.accepted_by)
      .maybeSingle();
    acceptedByName = profile?.full_name || null;
  }
  return {
    id: data.id,
    status: data.status,
    expiresAt: data.expires_at,
    acceptedByName,
  };
}
