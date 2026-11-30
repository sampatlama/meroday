import { parsePublicEnv } from '../env';

describe('parsePublicEnv', () => {
  it('accepts a URL and a publishable key', () => {
    const result = parsePublicEnv({
      EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      EXPO_PUBLIC_SUPABASE_KEY: 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',
    });
    expect(result.ok).toBe(true);
  });

  it('reports missing configuration instead of throwing', () => {
    const result = parsePublicEnv({});
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('supabaseUrl');
  });

  it('refuses secret / service-role keys', () => {
    const result = parsePublicEnv({
      EXPO_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
      EXPO_PUBLIC_SUPABASE_KEY: 'sb_secret_abcdefghijklmnopqrstuvwxyz',
    });
    expect(result.ok).toBe(false);
  });

  it('rejects non-http URLs', () => {
    expect(
      parsePublicEnv({
        EXPO_PUBLIC_SUPABASE_URL: 'javascript:alert(1)',
        EXPO_PUBLIC_SUPABASE_KEY: 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',
      }).ok,
    ).toBe(false);
  });
});
