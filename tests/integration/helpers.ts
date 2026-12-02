import { createClient } from '@supabase/supabase-js';

import { sendEmailCode } from '@/features/auth/api/authApi';

import type { AppSupabaseClient } from '@/shared/lib/supabase';
import { createChunkedStorage, type AsyncStorageLike } from '@/shared/lib/chunkedStorage';
import { errorKey } from '@/shared/lib/errors';
import type { Database } from '@/shared/lib/database.types';

/** In-memory stand-in for SecureStore, wrapped in the app's real chunking adapter. */
export function memoryDevice(): { storage: AsyncStorageLike; keys: () => string[] } {
  const map = new Map<string, string>();
  const storage = createChunkedStorage(
    {
      getItemAsync: async (k) => map.get(k) ?? null,
      setItemAsync: async (k, v) => {
        map.set(k, v);
      },
      deleteItemAsync: async (k) => {
        map.delete(k);
      },
    },
    // Small chunks prove the session survives being split.
    500,
  );
  return { storage, keys: () => [...map.keys()] };
}

/** A client configured like the app's (see src/shared/lib/supabase.ts). */
export function appClient(storage: AsyncStorageLike = memoryDevice().storage): AppSupabaseClient {
  return createClient<Database>(process.env.IT_SUPABASE_URL!, process.env.IT_SUPABASE_KEY!, {
    auth: {
      storage,
      autoRefreshToken: false,
      persistSession: true,
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  });
}

let counter = 0;
export function uniqueEmail(label: string): string {
  counter += 1;
  return `${label}.${Date.now()}.${counter}@example.test`;
}

export const PASSWORD = 'Correct-Horse-Battery-9';

interface MailpitMessage {
  ID: string;
  To: { Address: string }[];
  Subject: string;
}

/** Waits for an email to arrive in the local Mailpit inbox and returns its text body. */
export async function waitForEmail(to: string, timeoutMs = 10_000): Promise<string> {
  const base = process.env.IT_MAILPIT_URL!;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${base}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const json = (await res.json()) as { messages?: MailpitMessage[] };
    const message = json.messages?.[0];
    if (message) {
      const detail = (await (await fetch(`${base}/api/v1/message/${message.ID}`)).json()) as {
        Text?: string;
        HTML?: string;
      };
      return `${detail.Text ?? ''}\n${detail.HTML ?? ''}`;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No email for ${to} within ${timeoutMs}ms`);
}

/** Asserts that the promise rejects with an error the app maps to `key`. */
export async function expectErrorKey(promise: Promise<unknown>, key: string): Promise<void> {
  let error: unknown;
  try {
    await promise;
  } catch (e) {
    error = e;
  }
  expect(error).toBeDefined();
  expect(errorKey(error)).toBe(key);
}

/**
 * Signs `client` in with the emailed one-time code, exactly like the QR onboarding page.
 * Uses the six-digit code when the email template shows one (the project's OTP template);
 * the local default template only has a link, whose token hash proves the same thing.
 * Clears earlier mail for the address first so the newest email is read.
 */
export async function signInWithEmailCode(
  client: AppSupabaseClient,
  email: string,
): Promise<{ userId: string; usedSixDigitCode: boolean }> {
  const base = process.env.IT_MAILPIT_URL!;
  await fetch(`${base}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`, {
    method: 'DELETE',
  });
  // The app's own call (same options as the QR onboarding page).
  await sendEmailCode(client, email, { locale: 'en' });
  const body = await waitForEmail(email);
  const tokenHash = /[?&]token=([a-z0-9_]+)/.exec(body)?.[1];
  const type = /[?&]type=([a-z]+)/.exec(body)?.[1] as 'magiclink' | 'signup' | undefined;
  if (tokenHash && type) {
    const { data, error: verifyError } = await client.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    });
    if (verifyError) throw verifyError;
    return { userId: data.user!.id, usedSixDigitCode: false };
  }
  // Code-only template: the first standalone six-digit number in the plain-text part.
  const text = body.split('\n<')[0] ?? body;
  const code = /(?:^|\D)(\d{6})(?:\D|$)/.exec(text)?.[1];
  if (!code) throw new Error(`No code or link in the email to ${email}`);
  const { data, error: verifyError } = await client.auth.verifyOtp({
    email,
    token: code,
    type: 'email',
  });
  if (verifyError) throw verifyError;
  return { userId: data.user!.id, usedSixDigitCode: true };
}
