import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';

import type { AppSupabaseClient } from '@/shared/lib/supabase';

export type AuthStatus = 'initializing' | 'signedOut' | 'signedIn';

interface SessionState {
  status: AuthStatus;
  session: Session | null;
  setSession: (session: Session | null) => void;
}

/**
 * Mirror of the Supabase session for React. The source of truth is supabase-js, which
 * restores the session from secure storage on start and refreshes it automatically.
 * The session only identifies the user; it carries NO trusted role information.
 */
export const useSessionStore = create<SessionState>((set) => ({
  status: 'initializing',
  session: null,
  setSession: (session) => set({ session, status: session ? 'signedIn' : 'signedOut' }),
}));

/**
 * Restores the persisted session and subscribes to auth changes.
 * Returns an unsubscribe function.
 */
export function initializeAuth(client: AppSupabaseClient): () => void {
  const { setSession } = useSessionStore.getState();

  const { data } = client.auth.onAuthStateChange((_event, session) => {
    setSession(session);
  });

  client.auth
    .getSession()
    .then(({ data: { session } }) => setSession(session))
    .catch(() => setSession(null));

  return () => data.subscription.unsubscribe();
}
