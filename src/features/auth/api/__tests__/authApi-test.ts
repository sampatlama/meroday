import type { AppSupabaseClient } from '@/shared/lib/supabase';

import { completeAuthRedirect, parseAuthRedirectUrl, signUp } from '../authApi';

function fakeClient(auth: Record<string, jest.Mock>): AppSupabaseClient {
  return { auth } as unknown as AppSupabaseClient;
}

describe('parseAuthRedirectUrl', () => {
  it('reads PKCE codes from the query', () => {
    expect(parseAuthRedirectUrl('meroday://reset-password?code=abc123')).toEqual({
      code: 'abc123',
    });
  });

  it('reads implicit-flow tokens from the fragment', () => {
    expect(
      parseAuthRedirectUrl(
        'exp://192.168.1.2:8081/--/reset-password#access_token=a&refresh_token=b&type=recovery',
      ),
    ).toEqual({ access_token: 'a', refresh_token: 'b', type: 'recovery' });
  });

  it('decodes error descriptions', () => {
    expect(
      parseAuthRedirectUrl(
        'meroday://auth-callback?error=access_denied&error_description=Email+link+is+invalid',
      ),
    ).toMatchObject({ error_description: 'Email link is invalid' });
  });
});

describe('completeAuthRedirect', () => {
  const session = { access_token: 'a', user: { id: 'u' } };

  it('exchanges a PKCE code for a session', async () => {
    const exchangeCodeForSession = jest.fn().mockResolvedValue({ data: { session }, error: null });
    const client = fakeClient({ exchangeCodeForSession });
    await expect(completeAuthRedirect(client, { code: 'c' })).resolves.toBe(session);
    expect(exchangeCodeForSession).toHaveBeenCalledWith('c');
  });

  it('verifies a recovery token hash without needing the requesting device', async () => {
    const verifyOtp = jest.fn().mockResolvedValue({ data: { session }, error: null });
    const client = fakeClient({ verifyOtp });
    await expect(completeAuthRedirect(client, { token_hash: 'pkce_h' })).resolves.toBe(session);
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: 'pkce_h', type: 'recovery' });
  });

  it('sets the session from implicit-flow tokens', async () => {
    const setSession = jest.fn().mockResolvedValue({ data: { session }, error: null });
    const client = fakeClient({ setSession });
    await completeAuthRedirect(client, { access_token: 'a', refresh_token: 'r' });
    expect(setSession).toHaveBeenCalledWith({ access_token: 'a', refresh_token: 'r' });
  });

  it('fails clearly when the link carries nothing', async () => {
    await expect(completeAuthRedirect(fakeClient({}), {})).rejects.toMatchObject({
      code: 'flow_state_not_found',
    });
  });

  it('propagates Supabase errors', async () => {
    const error = { code: 'flow_state_expired' };
    const client = fakeClient({
      exchangeCodeForSession: jest.fn().mockResolvedValue({ data: { session: null }, error }),
    });
    await expect(completeAuthRedirect(client, { code: 'old' })).rejects.toBe(error);
  });
});

describe('signUp', () => {
  it('sends only profile metadata, never a role', async () => {
    const authSignUp = jest
      .fn()
      .mockResolvedValue({ data: { session: null, user: { id: 'u' } }, error: null });
    const result = await signUp(
      fakeClient({ signUp: authSignUp }),
      { fullName: 'Anna Huber', email: 'anna@example.at', password: 'Correct-Horse-9' },
      { emailRedirectTo: 'meroday://auth-callback', locale: 'de' },
    );
    const options = authSignUp.mock.calls[0][0].options;
    expect(options.data).toEqual({ full_name: 'Anna Huber', preferred_locale: 'de' });
    expect(JSON.stringify(options)).not.toMatch(/role/);
    expect(result).toEqual({ session: null, needsEmailConfirmation: true });
  });
});
