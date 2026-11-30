import { getLocales } from 'expo-localization';
import { create } from 'zustand';

import type { SupportedLocale } from '@/shared/constants/app';

import { resolveDeviceLocale } from './translate';

interface LocaleState {
  locale: SupportedLocale;
  setLocale: (locale: SupportedLocale) => void;
}

/**
 * Current UI language. Starts from the device language (German if unsupported).
 * Not persisted yet; a user preference will be stored with the profile later.
 */
export const useLocaleStore = create<LocaleState>((set) => ({
  locale: resolveDeviceLocale(getLocales()),
  setLocale: (locale) => set({ locale }),
}));
