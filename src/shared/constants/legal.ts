/**
 * Public legal pages (privacy policy, terms, imprint). URLs differ per environment and are
 * set as EAS variables; a link is shown only when its URL is configured.
 */
export const LEGAL_LINKS = {
  privacy: process.env.EXPO_PUBLIC_PRIVACY_URL ?? '',
  terms: process.env.EXPO_PUBLIC_TERMS_URL ?? '',
  imprint: process.env.EXPO_PUBLIC_IMPRINT_URL ?? '',
} as const;
