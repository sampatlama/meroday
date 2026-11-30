import { z } from 'zod';

/**
 * Public runtime configuration. Only EXPO_PUBLIC_* values are bundled into the app, so
 * only public values may live here: the project URL and the publishable (anon) key.
 * The service-role key must never be referenced anywhere in the app.
 */
const envSchema = z.object({
  supabaseUrl: z.url({ protocol: /^https?$/ }),
  supabaseKey: z
    .string()
    .min(20)
    .refine((key) => !key.startsWith('sb_secret_'), {
      message: 'A secret/service-role key must never be used in the app',
    }),
});

export type PublicEnv = z.infer<typeof envSchema>;

export type EnvResult = { ok: true; env: PublicEnv } | { ok: false; error: string };

export function parsePublicEnv(source: Record<string, string | undefined>): EnvResult {
  const result = envSchema.safeParse({
    supabaseUrl: source.EXPO_PUBLIC_SUPABASE_URL,
    supabaseKey: source.EXPO_PUBLIC_SUPABASE_KEY,
  });
  if (result.success) return { ok: true, env: result.data };
  return {
    ok: false,
    error: result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
  };
}

// Expo inlines EXPO_PUBLIC_* only for static `process.env.NAME` access.
export const publicEnv = parsePublicEnv({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_KEY: process.env.EXPO_PUBLIC_SUPABASE_KEY,
});
