import { dictionaries, resolveDeviceLocale, translate } from '../translate';

function collectLeaves(node: unknown, prefix = ''): [string, unknown][] {
  if (typeof node !== 'object' || node === null) return [[prefix, node]];
  return Object.entries(node).flatMap(([key, value]) =>
    collectLeaves(value, prefix ? `${prefix}.${key}` : key),
  );
}

describe('translate', () => {
  it('resolves nested keys per locale', () => {
    expect(translate('en', 'tabs.manager.schedule')).toBe('Schedule');
    expect(translate('de', 'tabs.manager.schedule')).toBe('Dienstplan');
  });

  it('interpolates parameters and leaves unknown placeholders intact', () => {
    expect(translate('en', 'greeting.morning', { name: 'Anna' })).toBe('Good morning, Anna');
    expect(translate('de', 'common.hours', { value: '7:30' })).toBe('7:30 Std.');
    expect(translate('en', 'greeting.morning')).toBe('Good morning, {{name}}');
  });
});

describe('dictionaries', () => {
  const enLeaves = collectLeaves(dictionaries.en);
  const deLeaves = collectLeaves(dictionaries.de);

  it('German has exactly the same keys as English', () => {
    expect(deLeaves.map(([k]) => k).sort()).toEqual(enLeaves.map(([k]) => k).sort());
  });

  it.each(['en', 'de'] as const)('%s has no empty strings', (locale) => {
    for (const [key, value] of collectLeaves(dictionaries[locale])) {
      expect({ key, ok: typeof value === 'string' && value.trim().length > 0 }).toEqual({
        key,
        ok: true,
      });
    }
  });

  it('uses the same placeholders in both languages', () => {
    const placeholders = (s: unknown) =>
      String(s)
        .match(/\{\{\w+\}\}/g)
        ?.sort() ?? [];
    const de = new Map(deLeaves);
    for (const [key, value] of enLeaves) {
      expect({ key, p: placeholders(de.get(key)) }).toEqual({ key, p: placeholders(value) });
    }
  });
});

describe('resolveDeviceLocale', () => {
  it('picks the first supported language', () => {
    expect(resolveDeviceLocale([{ languageCode: 'fr' }, { languageCode: 'en' }])).toBe('en');
    expect(resolveDeviceLocale([{ languageCode: 'de' }])).toBe('de');
  });

  it('falls back to German', () => {
    expect(resolveDeviceLocale([{ languageCode: 'tr' }, { languageCode: null }])).toBe('de');
    expect(resolveDeviceLocale([])).toBe('de');
  });
});
