import type { SupportedLocale } from '@/shared/constants/app';
import type { AppSupabaseClient } from '@/shared/lib/supabase';

import {
  AVATAR_BUCKET,
  avatarObjectPath,
  validateAvatarUpload,
  type AvatarMimeType,
} from '../domain/avatar';
import type { ChangeRequestField } from '../domain/permissions';

/**
 * Profile data access. Names and pictures are written ONLY through database functions that
 * enforce who may change what (see migration 20261208090000); the client merely passes input.
 */

function rejected(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

/** Owners, managers and people not yet in a business. Employees get `42501`. */
export async function updateMyDisplayName(client: AppSupabaseClient, fullName: string) {
  const { error } = await client.rpc('update_my_display_name', { p_full_name: fullName });
  if (error) throw error;
}

/** Owner → managers/employees; manager → employees in scope. Audited by the database. */
export async function setMemberDisplayName(
  client: AppSupabaseClient,
  membershipId: string,
  fullName: string,
) {
  const { error } = await client.rpc('set_member_display_name', {
    p_membership_id: membershipId,
    p_full_name: fullName,
  });
  if (error) throw error;
}

/** Language is a personal preference every user controls (also used for push messages). */
export async function updateMyLocale(
  client: AppSupabaseClient,
  userId: string,
  locale: SupportedLocale,
) {
  const { error } = await client
    .from('profiles')
    .update({ preferred_locale: locale })
    .eq('id', userId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Profile pictures
// ---------------------------------------------------------------------------

/**
 * Uploads a processed picture as a NEW object, points the profile at it and then removes the
 * previous file. Returns the new object path.
 */
export async function uploadMyAvatar(
  client: AppSupabaseClient,
  input: { userId: string; fileId: string; bytes: Uint8Array; mimeType: AvatarMimeType },
): Promise<string> {
  const problem = validateAvatarUpload({
    mimeType: input.mimeType,
    byteLength: input.bytes.byteLength,
  });
  if (problem) throw rejected(`avatar_${problem}`, problem);

  const path = avatarObjectPath(input.userId, input.fileId, input.mimeType);
  const { error: uploadError } = await client.storage
    .from(AVATAR_BUCKET)
    .upload(path, input.bytes, { contentType: input.mimeType, upsert: false });
  if (uploadError) throw uploadError;

  const { data: previous, error } = await client.rpc('set_my_avatar', { p_path: path });
  if (error) {
    // Don't leave an unreferenced file behind.
    await client.storage.from(AVATAR_BUCKET).remove([path]);
    throw error;
  }
  await removeObjectQuietly(client, previous);
  return path;
}

export async function removeMyAvatar(client: AppSupabaseClient): Promise<void> {
  // supabase-js types a null argument loosely; the function accepts null to clear.
  const { data: previous, error } = await client.rpc('set_my_avatar', {
    p_path: null as unknown as string,
  });
  if (error) throw error;
  await removeObjectQuietly(client, previous);
}

/** Deletes every picture in the user's own folder (used before account deletion). */
export async function removeAllMyAvatarFiles(client: AppSupabaseClient, userId: string) {
  const { data } = await client.storage.from(AVATAR_BUCKET).list(userId, { limit: 100 });
  const paths = (data ?? []).map((f) => `${userId}/${f.name}`);
  if (paths.length > 0) await client.storage.from(AVATAR_BUCKET).remove(paths);
}

async function removeObjectQuietly(client: AppSupabaseClient, path: string | null | undefined) {
  if (!path) return;
  // Best effort: the retention job removes anything left behind.
  try {
    await client.storage.from(AVATAR_BUCKET).remove([path]);
  } catch {
    // ignore
  }
}

/** Short-lived signed URLs (the bucket is private). Missing or unreadable paths are omitted. */
export async function createAvatarUrls(
  client: AppSupabaseClient,
  paths: readonly string[],
): Promise<Record<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  if (unique.length === 0) return {};
  const { data, error } = await client.storage.from(AVATAR_BUCKET).createSignedUrls(unique, 3600);
  if (error) throw error;
  const result: Record<string, string> = {};
  for (const item of data ?? []) {
    if (item.path && item.signedUrl && !item.error) result[item.path] = item.signedUrl;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Correction requests
// ---------------------------------------------------------------------------

export type ChangeRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface ChangeRequest {
  id: string;
  membershipId: string;
  field: ChangeRequestField;
  requestedValue: string;
  reason: string | null;
  status: ChangeRequestStatus;
  reviewNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
  memberName: string | null;
}

const REQUEST_COLUMNS =
  'id, membership_id, field, requested_value, reason, status, review_note, created_at, reviewed_at, membership:memberships(profile:profiles(full_name, email))';

interface RequestRow {
  id: string;
  membership_id: string;
  field: string;
  requested_value: string;
  reason: string | null;
  status: ChangeRequestStatus;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
  membership: { profile: { full_name: string; email: string | null } | null } | null;
}

function toRequest(row: RequestRow): ChangeRequest {
  const profile = row.membership?.profile;
  return {
    id: row.id,
    membershipId: row.membership_id,
    field: row.field as ChangeRequestField,
    requestedValue: row.requested_value,
    reason: row.reason,
    status: row.status,
    reviewNote: row.review_note,
    createdAt: row.created_at,
    reviewedAt: row.reviewed_at,
    memberName: profile?.full_name || profile?.email || null,
  };
}

/** The caller's own requests (RLS). */
export async function fetchMyChangeRequests(
  client: AppSupabaseClient,
  membershipId: string,
): Promise<ChangeRequest[]> {
  const { data, error } = await client
    .from('profile_change_requests')
    .select(REQUEST_COLUMNS)
    .eq('membership_id', membershipId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return (data as unknown as RequestRow[]).map(toRequest);
}

/** Pending requests a reviewer may handle (RLS limits them to members in scope). */
export async function fetchPendingChangeRequests(
  client: AppSupabaseClient,
  businessId: string,
  ownMembershipId: string,
): Promise<ChangeRequest[]> {
  const { data, error } = await client
    .from('profile_change_requests')
    .select(REQUEST_COLUMNS)
    .eq('business_id', businessId)
    .eq('status', 'pending')
    .neq('membership_id', ownMembershipId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data as unknown as RequestRow[]).map(toRequest);
}

export async function submitChangeRequest(
  client: AppSupabaseClient,
  input: { field: ChangeRequestField; requestedValue: string; reason?: string },
): Promise<string> {
  const { data, error } = await client.rpc('submit_change_request', {
    p_field: input.field,
    p_requested_value: input.requestedValue,
    ...(input.reason ? { p_reason: input.reason } : {}),
  });
  if (error) throw error;
  return data;
}

export async function cancelChangeRequest(client: AppSupabaseClient, requestId: string) {
  const { error } = await client.rpc('cancel_change_request', { p_request_id: requestId });
  if (error) throw error;
}

export async function reviewChangeRequest(
  client: AppSupabaseClient,
  input: { requestId: string; approve: boolean; note?: string },
) {
  const { error } = await client.rpc('review_change_request', {
    p_request_id: input.requestId,
    p_approve: input.approve,
    ...(input.note ? { p_note: input.note } : {}),
  });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Employment information (read-only for employees; RLS: own row, or managers in scope)
// ---------------------------------------------------------------------------

export interface EmploymentInfo {
  departmentName: string | null;
  positionName: string | null;
  employmentType: 'full_time' | 'part_time' | 'marginal' | 'apprentice' | 'other' | null;
  contractedWeeklyMinutes: number | null;
  startDate: string | null;
  phone: string | null;
}

export async function fetchEmploymentInfo(
  client: AppSupabaseClient,
  membershipId: string,
): Promise<EmploymentInfo | null> {
  const { data, error } = await client
    .from('employee_details')
    .select(
      'employment_type, contracted_weekly_minutes, start_date, phone, department:departments!employee_details_department_fkey(name), position:positions!employee_details_position_fkey(name)',
    )
    .eq('membership_id', membershipId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    departmentName: data.department?.name ?? null,
    positionName: data.position?.name ?? null,
    employmentType: data.employment_type,
    contractedWeeklyMinutes: data.contracted_weekly_minutes,
    startDate: data.start_date,
    phone: data.phone,
  };
}
