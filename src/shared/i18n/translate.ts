import { DEFAULT_LOCALE, isSupportedLocale, type SupportedLocale } from '@/shared/constants/app';

import { de } from './translations/de';
import { en } from './translations/en';
import type { TranslationKey, TranslationParams, Translations } from './types';

export const dictionaries: Record<SupportedLocale, Translations> = { de, en };

function lookup(dictionary: Translations, key: string): string | undefined {
  let node: unknown = dictionary;
  for (const segment of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Record<string, unknown>)[segment];
  }
  return typeof node === 'string' ? node : undefined;
}

/**
 * Resolves a key for a locale and fills `{{placeholders}}`.
 * Falls back to English, then to the key itself, so a missing string is visible but never crashes.
 */
export function translate(
  locale: SupportedLocale,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  const template = lookup(dictionaries[locale], key) ?? lookup(dictionaries.en, key) ?? key;
  if (!params) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

/** Picks the first supported language from the device's preferred list. */
export function resolveDeviceLocale(
  preferred: readonly { languageCode: string | null }[],
): SupportedLocale {
  for (const { languageCode } of preferred) {
    if (languageCode && isSupportedLocale(languageCode)) return languageCode;
  }
  return DEFAULT_LOCALE;
}
