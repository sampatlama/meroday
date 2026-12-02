/**
 * Reads the authentication methods (`amr`) from a Supabase access token. Used only to pick
 * the right UI step; the database checks the same claim on the server (`accept_invitation`).
 */
export function authMethods(accessToken: string | null | undefined): string[] {
  const payload = accessToken?.split('.')[1];
  if (!payload) return [];
  try {
    const json = decodeBase64Url(payload);
    const claims = JSON.parse(json) as { amr?: unknown };
    if (!Array.isArray(claims.amr)) return [];
    return claims.amr
      .map((entry) =>
        typeof entry === 'string'
          ? entry
          : entry && typeof entry === 'object' && 'method' in entry
            ? String((entry as { method: unknown }).method)
            : '',
      )
      .filter(Boolean);
  } catch {
    return [];
  }
}

/** True when the session was established with an emailed one-time code. */
export function verifiedByEmailCode(accessToken: string | null | undefined): boolean {
  return authMethods(accessToken).includes('otp');
}

function decodeBase64Url(value: string): string {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = globalThis.atob(padded);
  // UTF-8 decode without TextDecoder (not available on every React Native runtime).
  return decodeURIComponent(
    Array.from(binary, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''),
  );
}
