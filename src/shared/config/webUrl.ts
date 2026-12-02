import { Platform } from 'react-native';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/**
 * Validates the public web address QR codes point to. Accepts https anywhere and http only
 * for local development hosts. Returns the address without a trailing slash, query or
 * fragment, or null when it is missing or unusable.
 */
export function normalizeWebBaseUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  const secure = url.protocol === 'https:';
  const local = url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
  if ((!secure && !local) || url.username || url.password) return null;
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

/**
 * Public web address of MeroDay, used for links that must open in any browser (QR
 * invitations). Set `EXPO_PUBLIC_WEB_URL` per environment. On web the current origin is
 * the fallback, so a web build served from its own domain works without the variable.
 */
export function resolveWebBaseUrl(
  envValue: string | undefined,
  webOrigin: string | null,
): string | null {
  return normalizeWebBaseUrl(envValue) ?? normalizeWebBaseUrl(webOrigin);
}

export function getWebBaseUrl(): string | null {
  const origin =
    Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : null;
  // Expo inlines EXPO_PUBLIC_* only for static `process.env.NAME` access.
  return resolveWebBaseUrl(process.env.EXPO_PUBLIC_WEB_URL, origin);
}
