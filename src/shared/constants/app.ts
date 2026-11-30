/**
 * App-wide constants. Values here are product decisions, not environment config.
 * Environment-specific values (e.g. Supabase URL) will live in a typed env module.
 */

/** Meroday is Austria-first: all schedule times are interpreted in this zone. */
export const APP_TIMEZONE = 'Europe/Vienna' as const;

export const SUPPORTED_LOCALES = ['de', 'en'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: SupportedLocale = 'de';

export function isSupportedLocale(value: string): value is SupportedLocale {
  return (SUPPORTED_LOCALES as readonly string[]).includes(value);
}
