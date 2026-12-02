import { removeAllMyAvatarFiles } from '@/features/profile/api/profileApi';
import type { AppSupabaseClient } from '@/shared/lib/supabase';

/** Everything the signed-in user may read about themselves, as formatted JSON (GDPR Art. 15/20). */
export async function exportMyData(client: AppSupabaseClient): Promise<string> {
  const { data, error } = await client.rpc('export_my_data');
  if (error) throw error;
  return JSON.stringify(data, null, 2);
}

/**
 * Permanently deletes the signed-in user's account.
 *
 * The password is checked again first, so an unattended or stolen session is not enough to
 * destroy an account. The database refuses while the user is the only owner of a business.
 * Profile picture files are removed through the Storage API first (SQL cannot delete them);
 * anything left over is purged by the retention job. Deleting the auth user revokes every
 * session and refresh token, so all devices are signed out.
 */
export async function deleteMyAccount(
  client: AppSupabaseClient,
  input: { email: string; password: string },
): Promise<void> {
  const { data: signIn, error: authError } = await client.auth.signInWithPassword(input);
  if (authError) throw authError;

  try {
    await removeAllMyAvatarFiles(client, signIn.user.id);
  } catch {
    // Best effort; orphaned files are removed by the retention job.
  }

  const { error } = await client.rpc('delete_my_account');
  if (error) throw error;

  // The server session is already gone; clear what is stored on this device.
  try {
    await client.auth.signOut({ scope: 'local' });
  } catch {
    // Nothing left to revoke.
  }
}
