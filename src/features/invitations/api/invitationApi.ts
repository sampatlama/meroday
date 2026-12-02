import type { AppSupabaseClient } from '@/shared/lib/supabase';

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
  email: string;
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
    .select('id, email, role, status, location_id, expires_at')
    .eq('business_id', businessId)
    .eq('status', 'pending')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((i) => ({
    id: i.id,
    email: i.email,
    role: i.role,
    status: i.status,
    locationId: i.location_id,
    expiresAt: i.expires_at,
  }));
}
