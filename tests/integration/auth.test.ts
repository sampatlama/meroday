/**
 * Registration, login, logout, session restoration and password reset against the real
 * local Supabase Auth, using the app's own data-access functions.
 */
import {
  completeAuthRedirect,
  parseAuthRedirectUrl,
  requestPasswordReset,
  signIn,
  signOut,
  signUp,
  updatePassword,
} from '@/features/auth/api/authApi';
import { fetchMyMemberships, fetchMyProfile } from '@/features/businesses/api/businessApi';
import { decideAccess } from '@/features/businesses/domain/access';

import {
  PASSWORD,
  appClient,
  memoryDevice,
  uniqueEmail,
  waitForEmail,
  expectErrorKey,
} from './helpers';

describe('registration', () => {
  it('creates an account, a session and a profile; the new user has no business yet', async () => {
    const client = appClient();
    const email = uniqueEmail('owner');
    const result = await signUp(
      client,
      { fullName: 'Olivia Owner', email, password: PASSWORD },
      { emailRedirectTo: 'meroday://auth-callback', locale: 'de' },
    );
    // Local config has email confirmations off, so a session is returned immediately.
    expect(result.needsEmailConfirmation).toBe(false);
    const userId = result.session!.user.id;

    const profile = await fetchMyProfile(client, userId);
    expect(profile).toEqual({
      id: userId,
      email,
      fullName: 'Olivia Owner',
      preferredLocale: 'de',
      avatarPath: null,
    });

    const memberships = await fetchMyMemberships(client, userId);
    expect(decideAccess(memberships, null, new Map())).toEqual({ kind: 'noBusiness' });
  });

  it('rejects a second registration with the same email', async () => {
    const email = uniqueEmail('dup');
    await signUp(appClient(), { fullName: 'A', email, password: PASSWORD }, { locale: 'en' });
    await expectErrorKey(
      signUp(appClient(), { fullName: 'B', email, password: PASSWORD }, { locale: 'en' }),
      'errors.emailTaken',
    );
  });

  it('enforces the minimum password length on the server', async () => {
    await expectErrorKey(
      signUp(
        appClient(),
        { fullName: 'A', email: uniqueEmail('weak'), password: 'short' },
        { locale: 'en' },
      ),
      'errors.weakPassword',
    );
  });
});

describe('login and logout', () => {
  const email = uniqueEmail('login');
  beforeAll(async () => {
    const c = appClient();
    await signUp(c, { fullName: 'Lena Login', email, password: PASSWORD }, { locale: 'en' });
    await signOut(c);
  });

  it('logs in with email and password', async () => {
    const session = await signIn(appClient(), { email, password: PASSWORD });
    expect(session.user.email).toBe(email);
  });

  it('rejects a wrong password with a mapped error', async () => {
    await expectErrorKey(
      signIn(appClient(), { email, password: 'wrong-password' }),
      'errors.invalidCredentials',
    );
  });

  it('logout clears the stored session and revokes the refresh token', async () => {
    const device = memoryDevice();
    const client = appClient(device.storage);
    const session = await signIn(client, { email, password: PASSWORD });
    expect(device.keys().length).toBeGreaterThan(0);

    await signOut(client);
    expect((await client.auth.getSession()).data.session).toBeNull();
    expect(device.keys()).toEqual([]);

    const { error } = await appClient().auth.refreshSession({
      refresh_token: session.refresh_token,
    });
    expect(error).not.toBeNull();
  });
});

describe('session restoration', () => {
  it('restores the session from device storage after an app restart', async () => {
    const email = uniqueEmail('restore');
    const device = memoryDevice();
    const first = appClient(device.storage);
    const created = await signUp(
      first,
      { fullName: 'Rita Restore', email, password: PASSWORD },
      { locale: 'en' },
    );
    const userId = created.session!.user.id;
    // The session was split into several SecureStore-sized chunks.
    expect(device.keys().filter((k) => /\.\d+$/.test(k)).length).toBeGreaterThan(1);

    // "Restart": a brand-new client reading the same device storage.
    const restarted = appClient(device.storage);
    const { data } = await restarted.auth.getSession();
    expect(data.session?.user.id).toBe(userId);

    // The restored session is accepted by the API (RLS sees the same user).
    const profile = await fetchMyProfile(restarted, userId);
    expect(profile.fullName).toBe('Rita Restore');
  });

  it('a fresh device has no session', async () => {
    const { data } = await appClient().auth.getSession();
    expect(data.session).toBeNull();
  });
});

describe('password reset', () => {
  it('emails a reset link that lets the user set a new password', async () => {
    const email = uniqueEmail('reset');
    const setup = appClient();
    await signUp(setup, { fullName: 'Paul Reset', email, password: PASSWORD }, { locale: 'en' });
    await signOut(setup);

    // Same device requests the reset (PKCE verifier is stored there) …
    const device = memoryDevice();
    const client = appClient(device.storage);
    await requestPasswordReset(client, email, 'meroday://reset-password');

    // … the user opens the link from the email …
    const mail = await waitForEmail(email);
    const verifyUrl = /(http[^\s"'<>]+\/auth\/v1\/verify[^\s"'<>]+)/.exec(mail)?.[1];
    expect(verifyUrl).toBeDefined();
    const response = await fetch(verifyUrl!.replace(/&amp;/g, '&'), { redirect: 'manual' });
    const location = response.headers.get('location') ?? '';
    expect(location.startsWith('meroday://reset-password')).toBe(true);

    // … the app completes the redirect and saves the new password.
    const params = parseAuthRedirectUrl(location);
    await completeAuthRedirect(client, params);
    await updatePassword(client, 'brand-new-password');
    await signOut(client);

    await expect(signIn(appClient(), { email, password: PASSWORD })).rejects.toBeDefined();
    const session = await signIn(appClient(), { email, password: 'brand-new-password' });
    expect(session.user.email).toBe(email);
  });

  it('does not reveal whether an account exists', async () => {
    await expect(
      requestPasswordReset(appClient(), uniqueEmail('nobody'), 'meroday://reset-password'),
    ).resolves.toBeUndefined();
  });
});
