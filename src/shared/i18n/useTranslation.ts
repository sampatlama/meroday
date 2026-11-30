import { useCallback } from 'react';

import { useLocaleStore } from './localeStore';
import { translate } from './translate';
import type { TranslationKey, TranslationParams } from './types';

export function useTranslation() {
  const locale = useLocaleStore((state) => state.locale);
  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => translate(locale, key, params),
    [locale],
  );
  return { t, locale };
}
