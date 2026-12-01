import { z } from 'zod';

import type { AppSupabaseClient } from '@/shared/lib/supabase';

import { fromRow, toRow, type NotificationPreferences } from '../domain/preferences';

/**
 * Data access for push registration, preferences and the notification inbox.
 * Tokens are written only through the register/unregister RPCs; clients can never read them.
 */

export async function registerDevice(
  client: AppSupabaseClient,
  input: {
    installationId: string;
    token: string;
    platform: 'ios' | 'android';
    appVersion: string | null;
  },
): Promise<void> {
  const { error } = await client.rpc('register_push_device', {
    p_installation_id: input.installationId,
    p_expo_push_token: input.token,
    p_platform: input.platform,
    p_app_version: input.appVersion ?? undefined,
  });
  if (error) throw error;
}

export async function unregisterDevice(
  client: AppSupabaseClient,
  installationId: string,
): Promise<void> {
  const { error } = await client.rpc('unregister_push_device', {
    p_installation_id: installationId,
  });
  if (error) throw error;
}

const PREFERENCE_COLUMNS =
  'push_enabled, schedule_published, shift_updated, shift_cancelled, shift_reminder, invitation, reminder_minutes_before';

export async function fetchPreferences(
  client: AppSupabaseClient,
): Promise<NotificationPreferences> {
  const { data, error } = await client
    .from('notification_preferences')
    .select(PREFERENCE_COLUMNS)
    .maybeSingle();
  if (error) throw error;
  return fromRow(data);
}

/**
 * Update the user's row, or create it on first save. Not an upsert: an upsert also writes
 * `user_id` on conflict, and clients deliberately have no UPDATE privilege on that column.
 */
export async function savePreferences(
  client: AppSupabaseClient,
  userId: string,
  preferences: NotificationPreferences,
): Promise<NotificationPreferences> {
  const row = toRow(preferences);
  const update = () =>
    client
      .from('notification_preferences')
      .update(row)
      .eq('user_id', userId)
      .select(PREFERENCE_COLUMNS)
      .maybeSingle();

  const updated = await update();
  if (updated.error) throw updated.error;
  if (updated.data) return fromRow(updated.data);

  const inserted = await client
    .from('notification_preferences')
    .insert({ user_id: userId, ...row })
    .select(PREFERENCE_COLUMNS)
    .single();
  if (!inserted.error) return fromRow(inserted.data);
  // Another device created the row in the meantime: update it instead.
  if (inserted.error.code !== '23505') throw inserted.error;
  const retried = await update();
  if (retried.error) throw retried.error;
  return fromRow(retried.data);
}

const inboxRowSchema = z.object({
  id: z.string(),
  type: z.string(),
  data: z.unknown(),
  business_id: z.string(),
});
export type InboxEntry = { id: string; type: string; data: unknown; businessId: string };

/** One inbox row (RLS: only the recipient can read it), used to route a tapped push. */
export async function fetchInboxEntry(
  client: AppSupabaseClient,
  id: string,
): Promise<InboxEntry | null> {
  const { data, error } = await client
    .from('notifications')
    .select('id, type, data, business_id')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = inboxRowSchema.parse(data);
  return { id: row.id, type: row.type, data: row.data, businessId: row.business_id };
}

/** Marks an inbox entry as read (the only column clients may change). */
export async function markRead(client: AppSupabaseClient, id: string): Promise<void> {
  const { error } = await client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
    .is('read_at', null);
  if (error) throw error;
}
