/**
 * Public legal pages (privacy policy, terms, imprint). URLs differ per environment and are
 * set as EAS variables; a link is shown only when its URL is configured.
 */
export const LEGAL_LINKS = {
  privacy: process.env.EXPO_PUBLIC_PRIVACY_URL ?? '',
  terms: process.env.EXPO_PUBLIC_TERMS_URL ?? '',
  imprint: process.env.EXPO_PUBLIC_IMPRINT_URL ?? '',
} as const;

const EMAIL_PATTERN = /^[^\s@<>()"',;:]+@[^\s@<>()"',;:]+\.[^\s@<>()"',;:]+$/;

/** Validated support address, or '' when unset/invalid (callers then show a fallback). */
export function parseSupportEmail(value: string | undefined): string {
  const email = value?.trim().toLowerCase() ?? '';
  return EMAIL_PATTERN.test(email) && email.length <= 254 ? email : '';
}

/**
 * Support contact (account deletion requests, help). Set per environment as
 * EXPO_PUBLIC_SUPPORT_EMAIL; static `process.env.NAME` access so Expo inlines it.
 */
export const SUPPORT_EMAIL = parseSupportEmail(process.env.EXPO_PUBLIC_SUPPORT_EMAIL);

/** `mailto:` link with an encoded subject; works with Linking on web, iOS and Android. */
export function supportMailto(email: string, subject?: string): string {
  const query = subject ? `?subject=${encodeURIComponent(subject)}` : '';
  return `mailto:${email}${query}`;
}
