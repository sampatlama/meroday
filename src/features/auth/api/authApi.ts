import type { Session } from '@supabase/supabase-js';

import type { AppSupabaseClient } from '@/shared/lib/supabase';

import type { SignInInput, SignUpInput } from '../domain/schemas';

/**
 * Data access for Supabase Auth. Every function takes the client explicitly so it can be
 * exercised against a real local Supabase stack in integration tests.
 * Functions throw the Supabase error; callers map it with `errorKey`.
 */

export interface SignUpResult {
  /** Present when email confirmation is disabled; otherwise the user must confirm first. */
  session: Session | null;
  needsEmailConfirmation: boolean;
}

export async function signUp(
  client: AppSupabaseClient,
  input: SignUpInput,
  options: { emailRedirectTo?: string; locale: 'de' | 'en' },
): Promise<SignUpResult> {
  const { data, error } = await client.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      emailRedirectTo: options.emailRedirectTo,
      // Only profile metadata. Roles are NEVER taken from client metadata.
      data: { full_name: input.fullName, preferred_locale: options.locale },
    },
  });
  if (error) throw error;
  // Supabase returns a user without identities (and no error) for an existing email when
  // confirmations are on, to avoid account enumeration. Treat it like a normal sign-up.
  return { session: data.session, needsEmailConfirmation: data.session === null };
}

export async function signIn(client: AppSupabaseClient, input: SignInInput): Promise<Session> {
  const { data, error } = await client.auth.signInWithPassword(input);
  if (error) throw error;
  return data.session;
}

export async function signOut(client: AppSupabaseClient): Promise<void> {
  // 'local' ends this device's session even when offline.
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

export async function requestPasswordReset(
  client: AppSupabaseClient,
  email: string,
  redirectTo: string,
): Promise<void> {
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw error;
}

export async function updatePassword(client: AppSupabaseClient, password: string): Promise<void> {
  const { error } = await client.auth.updateUser({ password });
  if (error) throw error;
}

/**
 * Completes an auth redirect (email confirmation or password recovery).
 * PKCE links carry `?code=`; links from the implicit flow carry tokens in the fragment.
 */
export async function completeAuthRedirect(
  client: AppSupabaseClient,
  params: { code?: string; access_token?: string; refresh_token?: string },
): Promise<Session> {
  if (params.code) {
    const { data, error } = await client.auth.exchangeCodeForSession(params.code);
    if (error) throw error;
    return data.session;
  }
  if (params.access_token && params.refresh_token) {
    const { data, error } = await client.auth.setSession({
      access_token: params.access_token,
      refresh_token: params.refresh_token,
    });
    if (error) throw error;
    if (!data.session) throw new Error('No session');
    return data.session;
  }
  throw Object.assign(new Error('Missing auth code'), { code: 'flow_state_not_found' });
}

/** Reads code/token/error parameters from a redirect URL (query and fragment). */
export function parseAuthRedirectUrl(url: string): Record<string, string> {
  const result: Record<string, string> = {};
  const [beforeHash, hash = ''] = url.split('#');
  const query = beforeHash?.includes('?') ? beforeHash.slice(beforeHash.indexOf('?') + 1) : '';
  for (const part of [query, hash]) {
    for (const pair of part.split('&')) {
      if (!pair) continue;
      const [k, v = ''] = pair.split('=');
      if (k) result[decodeURIComponent(k)] = decodeURIComponent(v.replace(/\+/g, ' '));
    }
  }
  return result;
}
