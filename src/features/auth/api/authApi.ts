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

/**
 * Sends a six-digit sign-in code (the project's OTP email template). Creates the auth user
 * if needed, so the response is identical for new and existing addresses: nobody learns
 * whether an email has an account before proving they own it.
 */
export async function sendEmailCode(
  client: AppSupabaseClient,
  email: string,
  options: { locale: 'de' | 'en' },
): Promise<void> {
  const { error } = await client.auth.signInWithOtp({
    email,
    // `data` is applied only when this call creates the account (ignored for existing
    // ones), so `password_pending` marks accounts that still have to choose a password.
    options: {
      shouldCreateUser: true,
      data: { preferred_locale: options.locale, password_pending: true },
    },
  });
  if (error) throw error;
}

/** Verifies the emailed code. The resulting session proves ownership of the address. */
export async function verifyEmailCode(
  client: AppSupabaseClient,
  email: string,
  code: string,
): Promise<Session> {
  const { data, error } = await client.auth.verifyOtp({ email, token: code, type: 'email' });
  if (error) throw error;
  if (!data.session) throw new Error('verification returned no session');
  return data.session;
}

/**
 * True when the account was created by an email code and has not chosen a password yet.
 * UX only (which fields to show); it grants nothing.
 */
export function accountNeedsPassword(
  user: { user_metadata?: Record<string, unknown> } | null | undefined,
): boolean {
  return user?.user_metadata?.password_pending === true;
}

/** Sets the first password of an account created by an email code. */
export async function setInitialPassword(
  client: AppSupabaseClient,
  password: string,
): Promise<void> {
  const { error } = await client.auth.updateUser({ password, data: { password_pending: null } });
  if (error) throw error;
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
 * Password-reset emails carry `?token_hash=`, which works on any device (no PKCE verifier).
 * PKCE links carry `?code=`; links from the implicit flow carry tokens in the fragment.
 */
export async function completeAuthRedirect(
  client: AppSupabaseClient,
  params: { code?: string; token_hash?: string; access_token?: string; refresh_token?: string },
): Promise<Session> {
  if (params.token_hash) {
    const { data, error } = await client.auth.verifyOtp({
      token_hash: params.token_hash,
      type: 'recovery',
    });
    if (error) throw error;
    if (!data.session) throw new Error('verification returned no session');
    return data.session;
  }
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

/**
 * Starts a login-email change. Supabase sends confirmation links (to both the current and
 * the new address when "secure email change" is on); `auth.users.email`, and with it
 * `profiles.email`, change only after confirmation.
 */
export async function requestEmailChange(
  client: AppSupabaseClient,
  input: { currentEmail: string; newEmail: string; redirectTo: string },
): Promise<void> {
  if (input.newEmail.trim().toLowerCase() === input.currentEmail.trim().toLowerCase()) {
    throw Object.assign(new Error('same email'), { code: 'same_email' });
  }
  const { error } = await client.auth.updateUser(
    { email: input.newEmail.trim().toLowerCase() },
    { emailRedirectTo: input.redirectTo },
  );
  if (error) throw error;
}

/** Re-checks the current password before setting a new one (a stolen session is not enough). */
export async function changePassword(
  client: AppSupabaseClient,
  input: { email: string; currentPassword: string; newPassword: string },
): Promise<void> {
  const { error: authError } = await client.auth.signInWithPassword({
    email: input.email,
    password: input.currentPassword,
  });
  if (authError) throw authError;
  await updatePassword(client, input.newPassword);
}

/**
 * Ends sessions on the server. 'others' keeps this device signed in; 'global' ends every
 * session including this one. Revoked devices lose access when their access token expires.
 */
export async function signOutSessions(
  client: AppSupabaseClient,
  scope: 'others' | 'global',
): Promise<void> {
  const { error } = await client.auth.signOut({ scope });
  if (error) throw error;
}
