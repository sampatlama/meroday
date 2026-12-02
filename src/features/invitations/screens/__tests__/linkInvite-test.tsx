import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';

import { useSessionStore } from '@/features/auth/store/sessionStore';
import { useLocaleStore } from '@/shared/i18n';

import { usePendingInviteStore } from '../../store/pendingInviteStore';
import { AcceptInvitationScreen } from '../AcceptInvitationScreen';

const mockAuth = {
  signInWithOtp: jest.fn(),
  verifyOtp: jest.fn(),
  updateUser: jest.fn(),
  signOut: jest.fn().mockResolvedValue({ error: null }),
};
const mockRpc = jest.fn();
const mockAccess = jest.fn();

jest.mock('@/shared/lib/supabase', () => {
  const client = {
    get auth() {
      return mockAuth;
    },
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: () => ({
      select: () => ({
        eq: (_column: string, id: string) => ({
          single: () =>
            Promise.resolve({
              data: {
                id,
                email: 'new@example.at',
                full_name: '',
                preferred_locale: 'en',
                avatar_path: null,
              },
              error: null,
            }),
        }),
      }),
    }),
  };
  return { supabase: client, requireSupabase: () => client };
});

jest.mock('@/features/auth/hooks/useAppAccess', () => ({
  useAppAccess: () => mockAccess(),
  useActiveMembership: () => null,
}));

jest.mock('@/features/notifications', () => ({
  unregisterThisDevice: jest.fn().mockResolvedValue(undefined),
}));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const routes = { index: () => null, invite: AcceptInvitationScreen };
const TOKEN = 'cd'.repeat(32);

const linkPreview = {
  state: 'valid',
  kind: 'link',
  business_name: 'Gasthaus Linde',
  location_name: 'Hauptlokal',
  role: 'employee',
  email: null,
  expires_at: '2026-12-03T12:00:00Z',
};

function jwt(amr: string): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256' })}.${encode({ sub: 'u1', amr: [{ method: amr, timestamp: 1 }] })}.sig`;
}

function signedIn(amr: 'otp' | 'password', email = 'new@example.at', newAccount = false) {
  useSessionStore.setState({
    status: 'signedIn',
    session: {
      access_token: jwt(amr),
      user: { id: 'u1', email, user_metadata: newAccount ? { password_pending: true } : {} },
    } as never,
  });
}

function rpcRouter(overrides: Record<string, unknown> = {}) {
  mockRpc.mockImplementation((fn: string) => {
    if (fn in overrides) return Promise.resolve(overrides[fn]);
    if (fn === 'preview_invitation') return Promise.resolve({ data: [linkPreview], error: null });
    if (fn === 'accept_invitation') return Promise.resolve({ data: 'membership-1', error: null });
    return Promise.resolve({ data: null, error: { message: 'unexpected' } });
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  useLocaleStore.setState({ locale: 'en' });
  useSessionStore.setState({ status: 'signedOut', session: null });
  usePendingInviteStore.setState({ token: null, accepted: null, hydrated: true });
  mockAccess.mockReturnValue({ kind: 'signedOut' });
});

describe('dead invitations', () => {
  it.each([
    ['expired', 'screen-invite-expired', 'This invitation has expired'],
    ['revoked', 'screen-invite-revoked', 'This invitation was revoked'],
    ['used', 'screen-invite-used', 'This invitation was already used'],
    ['not_found', 'screen-invite-invalid', 'Invitation not available'],
  ])('explains a %s invitation', async (state, testID, title) => {
    rpcRouter({
      preview_invitation: {
        data: [{ ...linkPreview, state, business_name: null, location_name: null }],
        error: null,
      },
    });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    expect(await screen.findByTestId(testID)).toBeOnTheScreen();
    expect(screen.getAllByText(title).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('link-invite-email')).toBeNull();
  });
});

describe('QR / link invitation onboarding', () => {
  it('shows the business and asks for the employee’s own email', async () => {
    rpcRouter();
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    expect(await screen.findByTestId('screen-invite-link')).toBeOnTheScreen();
    expect(screen.getByTestId('invite-business-name')).toHaveTextContent('Gasthaus Linde');
    expect(screen.getByTestId('link-invite-email')).toHaveDisplayValue('');
    // The token is remembered so the flow resumes after app switches.
    expect(usePendingInviteStore.getState().token).toBe(TOKEN);
  });

  it('validates the email and sends a code without revealing whether an account exists', async () => {
    rpcRouter();
    mockAuth.signInWithOtp.mockResolvedValue({ data: {}, error: null });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    await fireEvent.changeText(await screen.findByTestId('link-invite-email'), 'not-an-email');
    await fireEvent.press(screen.getByTestId('link-invite-send-code'));
    expect(screen.getByText('Enter a valid email address.')).toBeOnTheScreen();
    expect(mockAuth.signInWithOtp).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('link-invite-email'), '  New@Example.at ');
    await fireEvent.press(screen.getByTestId('link-invite-send-code'));
    expect(await screen.findByTestId('link-invite-code')).toBeOnTheScreen();
    expect(mockAuth.signInWithOtp).toHaveBeenCalledWith({
      email: 'new@example.at',
      options: { shouldCreateUser: true, data: { preferred_locale: 'en', password_pending: true } },
    });
  });

  it('verifies the six-digit code and reports a wrong code clearly', async () => {
    rpcRouter();
    mockAuth.signInWithOtp.mockResolvedValue({ data: {}, error: null });
    mockAuth.verifyOtp.mockResolvedValueOnce({
      data: { session: null },
      error: { code: 'otp_expired', message: 'Token has expired or is invalid' },
    });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    await fireEvent.changeText(await screen.findByTestId('link-invite-email'), 'new@example.at');
    await fireEvent.press(screen.getByTestId('link-invite-send-code'));
    await fireEvent.changeText(await screen.findByTestId('link-invite-code'), '12 3');
    await fireEvent.press(screen.getByTestId('link-invite-verify'));
    expect(screen.getByText('Enter the six digits from the email.')).toBeOnTheScreen();

    await fireEvent.changeText(screen.getByTestId('link-invite-code'), '123 456');
    await fireEvent.press(screen.getByTestId('link-invite-verify'));
    expect(await screen.findByTestId('link-invite-code-error')).toHaveTextContent(
      /This code is wrong or has expired/,
    );
    expect(mockAuth.verifyOtp).toHaveBeenCalledWith({
      email: 'new@example.at',
      token: '123456',
      type: 'email',
    });
  });

  it('lets a verified new account choose name and password, then joins', async () => {
    rpcRouter();
    signedIn('otp', 'new@example.at', true);
    mockAccess.mockReturnValue({ kind: 'noBusiness' });
    mockAuth.updateUser.mockResolvedValue({ data: {}, error: null });
    const router = await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });

    expect(await screen.findByTestId('link-invite-password')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('link-invite-join'));
    expect(mockRpc).not.toHaveBeenCalledWith('accept_invitation', expect.anything());

    await fireEvent.changeText(screen.getByTestId('link-invite-name'), '  Nora   Neu ');
    await fireEvent.changeText(screen.getByTestId('link-invite-password'), 'Correct-Horse-9');
    await fireEvent.changeText(screen.getByTestId('link-invite-password-confirm'), 'different');
    await fireEvent.press(screen.getByTestId('link-invite-join'));
    expect(screen.getByText('The passwords do not match.')).toBeOnTheScreen();

    await fireEvent.changeText(
      screen.getByTestId('link-invite-password-confirm'),
      'Correct-Horse-9',
    );
    await fireEvent.press(screen.getByTestId('link-invite-join'));
    await waitFor(() => expect(router.getPathname()).toBe('/'));
    expect(mockAuth.updateUser).toHaveBeenCalledWith({
      password: 'Correct-Horse-9',
      data: { password_pending: null },
    });
    expect(mockRpc).toHaveBeenCalledWith('accept_invitation', {
      p_token: TOKEN,
      p_full_name: 'Nora Neu',
    });
    expect(usePendingInviteStore.getState().token).toBeNull();
  });

  it('does not ask an existing account for a new password', async () => {
    rpcRouter();
    signedIn('otp');
    mockAccess.mockReturnValue({ kind: 'noBusiness' });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    expect(await screen.findByTestId('link-invite-name')).toBeOnTheScreen();
    expect(screen.queryByTestId('link-invite-password')).toBeNull();
  });

  it('explains that an account in another business cannot join', async () => {
    rpcRouter();
    signedIn('otp', 'busy@example.at');
    mockAccess.mockReturnValue({
      kind: 'ready',
      experience: 'employee',
      membership: { businessName: 'Café Anders', businessId: 'b2' },
    });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    expect(await screen.findByTestId('link-invite-other-business')).toBeOnTheScreen();
    expect(
      screen.getByText(/busy@example\.at is already part of another MeroDay business/),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('link-invite-join')).toBeNull();
  });

  it('shows the server’s answer when the account joined another business meanwhile', async () => {
    rpcRouter({
      accept_invitation: {
        data: null,
        error: { code: '23505', message: 'this account already belongs to another business' },
      },
    });
    signedIn('otp');
    mockAccess.mockReturnValue({ kind: 'noBusiness' });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    await fireEvent.changeText(await screen.findByTestId('link-invite-name'), 'Nora Neu');
    await fireEvent.press(screen.getByTestId('link-invite-join'));
    expect(await screen.findByTestId('link-invite-other-business')).toBeOnTheScreen();
  });

  it.each([
    ['invitation has already been used', 'This invitation was already used.'],
    ['invitation has been revoked', 'This invitation was revoked.'],
    ['invitation has expired', 'This invitation has expired.'],
  ])('reports “%s” while joining', async (message, text) => {
    rpcRouter({
      accept_invitation: { data: null, error: { code: '42501', message } },
    });
    signedIn('otp');
    mockAccess.mockReturnValue({ kind: 'noBusiness' });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    await fireEvent.changeText(await screen.findByTestId('link-invite-name'), 'Nora Neu');
    await fireEvent.press(screen.getByTestId('link-invite-join'));
    expect(await screen.findByTestId('link-invite-join-error')).toHaveTextContent(text, {
      exact: false,
    });
  });

  it('asks a password session to confirm the address with a code first', async () => {
    rpcRouter();
    signedIn('password', 'pw@example.at');
    mockAccess.mockReturnValue({ kind: 'noBusiness' });
    mockAuth.signInWithOtp.mockResolvedValue({ data: {}, error: null });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    expect(screen.queryByTestId('link-invite-join')).toBeNull();
    await fireEvent.press(await screen.findByTestId('link-invite-continue-as'));
    expect(await screen.findByTestId('link-invite-code')).toBeOnTheScreen();
    expect(mockAuth.signInWithOtp).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'pw@example.at' }),
    );
  });
});
