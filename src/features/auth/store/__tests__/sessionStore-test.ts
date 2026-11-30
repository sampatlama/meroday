import type { AppSupabaseClient } from '@/shared/lib/supabase';

import { initializeAuth, useSessionStore } from '../sessionStore';

type Listener = (event: string, session: unknown) => void;

function fakeAuthClient(persistedSession: unknown) {
  let listener: Listener | null = null;
  const unsubscribe = jest.fn();
  const client = {
    auth: {
      getSession: jest.fn().mockResolvedValue({ data: { session: persistedSession } }),
      onAuthStateChange: jest.fn((cb: Listener) => {
        listener = cb;
        return { data: { subscription: { unsubscribe } } };
      }),
    },
  } as unknown as AppSupabaseClient;
  return { client, emit: (event: string, s: unknown) => listener?.(event, s), unsubscribe };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => useSessionStore.setState({ status: 'initializing', session: null }));

describe('session restoration', () => {
  it('starts initializing, then restores a persisted session', async () => {
    const session = { user: { id: 'user-1', email: 'anna@example.at' } };
    const { client } = fakeAuthClient(session);
    expect(useSessionStore.getState().status).toBe('initializing');
    initializeAuth(client);
    await flush();
    expect(useSessionStore.getState()).toMatchObject({ status: 'signedIn', session });
  });

  it('is signed out when nothing is persisted', async () => {
    const { client } = fakeAuthClient(null);
    initializeAuth(client);
    await flush();
    expect(useSessionStore.getState().status).toBe('signedOut');
  });

  it('follows sign-in and sign-out events', async () => {
    const { client, emit } = fakeAuthClient(null);
    initializeAuth(client);
    await flush();
    emit('SIGNED_IN', { user: { id: 'u' } });
    expect(useSessionStore.getState().status).toBe('signedIn');
    emit('SIGNED_OUT', null);
    expect(useSessionStore.getState()).toMatchObject({ status: 'signedOut', session: null });
  });

  it('unsubscribes on cleanup', () => {
    const { client, unsubscribe } = fakeAuthClient(null);
    const cleanup = initializeAuth(client);
    cleanup();
    expect(unsubscribe).toHaveBeenCalled();
  });
});
