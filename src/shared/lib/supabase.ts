import 'react-native-url-polyfill/auto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { publicEnv } from '@/shared/config/env';

import type { Database } from './database.types';
import { secureStorage } from './secureStorage';

export type AppSupabaseClient = SupabaseClient<Database>;

/**
 * The single Supabase client for the app.
 *
 * - Uses only the public URL and publishable key.
 * - Persists the session in secure storage so it survives app restarts.
 * - PKCE flow: email links carry a one-time code, never tokens.
 * - `null` when configuration is missing; the root layout shows a configuration error.
 */
export const supabase: AppSupabaseClient | null = publicEnv.ok
  ? createClient<Database>(publicEnv.env.supabaseUrl, publicEnv.env.supabaseKey, {
      auth: {
        storage: secureStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        flowType: 'pkce',
      },
    })
  : null;

export function requireSupabase(): AppSupabaseClient {
  if (!supabase) {
    throw new Error(
      publicEnv.ok
        ? 'Supabase client unavailable'
        : `Supabase is not configured: ${publicEnv.error}`,
    );
  }
  return supabase;
}

// Refresh tokens only while the app is in the foreground (recommended for React Native).
if (supabase && Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}
