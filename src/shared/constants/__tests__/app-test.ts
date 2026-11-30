import { APP_TIMEZONE, DEFAULT_LOCALE, isSupportedLocale, SUPPORTED_LOCALES } from '../app';

describe('app constants', () => {
  it('uses the Vienna timezone', () => {
    expect(APP_TIMEZONE).toBe('Europe/Vienna');
  });

  it('defaults to German and supports English', () => {
    expect(DEFAULT_LOCALE).toBe('de');
    expect(SUPPORTED_LOCALES).toEqual(['de', 'en']);
  });

  it('narrows supported locale strings', () => {
    expect(isSupportedLocale('de')).toBe(true);
    expect(isSupportedLocale('en')).toBe(true);
    expect(isSupportedLocale('fr')).toBe(false);
    expect(isSupportedLocale('')).toBe(false);
  });
});
