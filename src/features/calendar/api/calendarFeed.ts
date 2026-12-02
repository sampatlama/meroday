import { publicEnv } from '@/shared/config/env';
import type { AppSupabaseClient } from '@/shared/lib/supabase';

export interface CalendarFeedStatus {
  createdAt: string;
  lastUsedAt: string | null;
}

/** Whether the signed-in user has an active feed link (the secret itself is never readable). */
export async function fetchFeedStatus(
  client: AppSupabaseClient,
): Promise<CalendarFeedStatus | null> {
  const { data, error } = await client
    .from('calendar_feeds')
    .select('created_at, last_used_at')
    .maybeSingle();
  if (error) throw error;
  return data ? { createdAt: data.created_at, lastUsedAt: data.last_used_at } : null;
}

/** Creates or replaces the feed. The returned secret is shown once and never stored in the app. */
export async function createFeed(client: AppSupabaseClient): Promise<string> {
  const { data, error } = await client.rpc('create_calendar_feed');
  if (error) throw error;
  return data;
}

export async function revokeFeed(client: AppSupabaseClient): Promise<void> {
  const { error } = await client.rpc('revoke_calendar_feed');
  if (error) throw error;
}

export function feedUrl(token: string): string {
  const base = publicEnv.ok ? publicEnv.env.supabaseUrl : '';
  return `${base}/functions/v1/calendar-feed?t=${token}`;
}

/** `webcal://` makes calendar apps offer to subscribe instead of downloading a file. */
export function webcalUrl(token: string): string {
  return feedUrl(token).replace(/^https?:/, 'webcal:');
}
