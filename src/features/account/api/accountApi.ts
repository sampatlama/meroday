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
 */
export async function deleteMyAccount(
  client: AppSupabaseClient,
  input: { email: string; password: string },
): Promise<void> {
  const { error: authError } = await client.auth.signInWithPassword(input);
  if (authError) throw authError;

  const { error } = await client.rpc('delete_my_account');
  if (error) throw error;

  // The server session is already gone; clear what is stored on this device.
  try {
    await client.auth.signOut({ scope: 'local' });
  } catch {
    // Nothing left to revoke.
  }
}
