import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';

import { useSessionStore } from '@/features/auth/store/sessionStore';
import { AcceptInvitationScreen } from '@/features/invitations/screens/AcceptInvitationScreen';
import { usePendingInviteStore } from '@/features/invitations/store/pendingInviteStore';
import { useLocaleStore } from '@/shared/i18n';

import { SignInScreen } from '../SignInScreen';
import { SignUpScreen } from '../SignUpScreen';

const mockAuth = {
  signInWithPassword: jest.fn(),
  signUp: jest.fn(),
  signOut: jest.fn().mockResolvedValue({ error: null }),
};
const mockRpc = jest.fn();
jest.mock('@/shared/lib/supabase', () => {
  // Getter: jest hoists this factory above the mock variables' initialisation.
  const client = {
    get auth() {
      return mockAuth;
    },
    rpc: (...args: unknown[]) => mockRpc(...args),
    // Own profile (name prefilled on the invitation screen).
    from: () => ({
      select: () => ({
        eq: (_column: string, id: string) => ({
          single: () =>
            Promise.resolve({
              data: {
                id,
                email: 'anna@example.at',
                full_name: 'Anna Huber',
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

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const routes = {
  index: () => null,
  'sign-in': SignInScreen,
  'sign-up': SignUpScreen,
  invite: AcceptInvitationScreen,
};

const TOKEN = 'ab'.repeat(32);
const preview = {
  state: 'valid',
  kind: 'email',
  business_name: 'Gasthaus Linde',
  location_name: 'Hauptlokal',
  role: 'employee',
  email: 'anna@example.at',
  expires_at: '2026-12-07T12:00:00Z',
};

beforeEach(() => {
  jest.clearAllMocks();
  useLocaleStore.setState({ locale: 'en' });
  useSessionStore.setState({ status: 'signedOut', session: null });
  usePendingInviteStore.setState({ token: null, hydrated: true, accepted: null });
});

describe('SignInScreen', () => {
  it('validates before calling the server', async () => {
    await renderRouter(routes, { initialUrl: '/sign-in', wrapper });
    await fireEvent.press(screen.getByTestId('sign-in-submit'));
    expect(screen.getAllByText('This field is required.')).toHaveLength(2);
    expect(mockAuth.signInWithPassword).not.toHaveBeenCalled();
  });

  it('signs in with the normalised email', async () => {
    mockAuth.signInWithPassword.mockResolvedValue({ data: { session: {} }, error: null });
    await renderRouter(routes, { initialUrl: '/sign-in', wrapper });
    await fireEvent.changeText(screen.getByTestId('sign-in-email'), ' Anna@Example.AT ');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'Correct-Horse-9');
    await fireEvent.press(screen.getByTestId('sign-in-submit'));
    await waitFor(() =>
      expect(mockAuth.signInWithPassword).toHaveBeenCalledWith({
        email: 'anna@example.at',
        password: 'Correct-Horse-9',
      }),
    );
  });

  it('shows a friendly error for wrong credentials', async () => {
    mockAuth.signInWithPassword.mockResolvedValue({
      data: { session: null },
      error: { code: 'invalid_credentials', message: 'Invalid login credentials' },
    });
    await renderRouter(routes, { initialUrl: '/sign-in', wrapper });
    await fireEvent.changeText(screen.getByLabelText('Email'), 'anna@example.at');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong-password');
    await fireEvent.press(screen.getByTestId('sign-in-submit'));
    expect(await screen.findByText('Email or password is incorrect.')).toBeOnTheScreen();
  });
  it('switches between German and English before signing in', async () => {
    await renderRouter(routes, { initialUrl: '/sign-in', wrapper });
    expect(screen.getByText('Welcome back')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('sign-in-language-de'));
    expect(useLocaleStore.getState().locale).toBe('de');
    expect(screen.getByTestId('sign-in-submit')).toHaveTextContent(/Anmelden/);
    await fireEvent.press(screen.getByTestId('sign-in-language-en'));
    expect(useLocaleStore.getState().locale).toBe('en');
  });
});

describe('SignUpScreen', () => {
  it('asks the user to confirm their email when required', async () => {
    mockAuth.signUp.mockResolvedValue({ data: { session: null, user: { id: 'u' } }, error: null });
    await renderRouter(routes, { initialUrl: '/sign-up', wrapper });
    await fireEvent.changeText(screen.getByLabelText('Full name'), 'Anna Huber');
    await fireEvent.changeText(screen.getByLabelText('Email'), 'anna@example.at');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'Correct-Horse-9');
    await fireEvent.press(screen.getByTestId('sign-up-submit'));
    expect(await screen.findByTestId('screen-check-email')).toBeOnTheScreen();
    expect(mockAuth.signUp.mock.calls[0][0].options.data).toEqual({
      full_name: 'Anna Huber',
      preferred_locale: 'en',
    });
  });

  it('reports an existing account', async () => {
    mockAuth.signUp.mockResolvedValue({
      data: { session: null, user: null },
      error: { code: 'user_already_exists' },
    });
    await renderRouter(routes, { initialUrl: '/sign-up', wrapper });
    await fireEvent.changeText(screen.getByLabelText('Full name'), 'Anna');
    await fireEvent.changeText(screen.getByLabelText('Email'), 'anna@example.at');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'Correct-Horse-9');
    await fireEvent.press(screen.getByTestId('sign-up-submit'));
    expect(await screen.findByTestId('sign-up-error')).toHaveTextContent(
      /An account with this email already exists\. Sign in instead\./,
    );
  });
});

describe('AcceptInvitationScreen', () => {
  const rpcRouter = (overrides: Record<string, unknown> = {}) =>
    mockRpc.mockImplementation((fn: string) => {
      if (fn in overrides) return Promise.resolve(overrides[fn]);
      if (fn === 'preview_invitation') return Promise.resolve({ data: [preview], error: null });
      if (fn === 'accept_invitation') return Promise.resolve({ data: 'membership-1', error: null });
      return Promise.resolve({ data: null, error: { message: 'unexpected' } });
    });

  it('rejects malformed links without calling the server', async () => {
    await renderRouter(routes, { initialUrl: '/invite?token=nope', wrapper });
    expect(screen.getByTestId('screen-invite-invalid')).toBeOnTheScreen();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('shows invalid/expired invitations as unavailable', async () => {
    rpcRouter({ preview_invitation: { data: [], error: null } });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    expect(await screen.findByTestId('screen-invite-invalid')).toBeOnTheScreen();
  });

  it('asks signed-out users to sign in or register, and remembers the invitation', async () => {
    rpcRouter();
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    expect(await screen.findByText('Gasthaus Linde')).toBeOnTheScreen();
    expect(screen.getByTestId('invite-sign-up')).toBeOnTheScreen();
    expect(screen.queryByTestId('invite-accept')).toBeNull();
    expect(usePendingInviteStore.getState().token).toBe(TOKEN);
  });

  it('lets the invited user accept', async () => {
    rpcRouter();
    useSessionStore.setState({
      status: 'signedIn',
      session: { user: { id: 'u1', email: 'Anna@Example.at' } } as never,
    });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    await waitFor(() => expect(screen.getByTestId('invite-name')).toHaveDisplayValue('Anna Huber'));
    await fireEvent.press(screen.getByTestId('invite-accept'));
    expect(await screen.findByTestId('screen-invite-accepted')).toBeOnTheScreen();
    expect(mockRpc).toHaveBeenCalledWith('accept_invitation', {
      p_token: TOKEN,
      p_full_name: 'Anna Huber',
    });
    expect(usePendingInviteStore.getState().token).toBeNull();
  });

  it('lets the invitee choose their display name while accepting', async () => {
    rpcRouter();
    useSessionStore.setState({
      status: 'signedIn',
      session: { user: { id: 'u1', email: 'anna@example.at' } } as never,
    });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    await waitFor(() => expect(screen.getByTestId('invite-name')).toHaveDisplayValue('Anna Huber'));
    await fireEvent.changeText(screen.getByTestId('invite-name'), '   ');
    await fireEvent.press(screen.getByTestId('invite-accept'));
    expect(await screen.findByText('This field is required.')).toBeOnTheScreen();
    expect(mockRpc).not.toHaveBeenCalledWith('accept_invitation', expect.anything());

    await fireEvent.changeText(screen.getByTestId('invite-name'), '  Anna   Maria Huber ');
    await fireEvent.press(screen.getByTestId('invite-accept'));
    expect(await screen.findByTestId('screen-invite-accepted')).toBeOnTheScreen();
    expect(mockRpc).toHaveBeenCalledWith('accept_invitation', {
      p_token: TOKEN,
      p_full_name: 'Anna Maria Huber',
    });
  });

  it('keeps showing success after the route re-mounts (access changed on accept)', async () => {
    // Accepting makes the invitation unavailable, so a fresh preview returns nothing.
    rpcRouter({ preview_invitation: { data: [], error: null } });
    usePendingInviteStore.setState({ accepted: { token: TOKEN, businessName: 'Gasthaus Linde' } });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    expect(await screen.findByTestId('screen-invite-accepted')).toBeOnTheScreen();
    expect(screen.getAllByText('Welcome to Gasthaus Linde!').length).toBeGreaterThan(0);
  });

  it('blocks acceptance from a different account', async () => {
    rpcRouter();
    useSessionStore.setState({
      status: 'signedIn',
      session: { user: { id: 'u2', email: 'someone@else.at' } } as never,
    });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    expect(await screen.findByTestId('invite-switch-account')).toBeOnTheScreen();
    expect(screen.queryByTestId('invite-accept')).toBeNull();
  });

  it('explains when the server rejects the invitation (e.g. already used)', async () => {
    rpcRouter({
      accept_invitation: {
        data: null,
        error: { code: '42501', message: 'invitation is invalid or has expired' },
      },
    });
    useSessionStore.setState({
      status: 'signedIn',
      session: { user: { id: 'u1', email: 'anna@example.at' } } as never,
    });
    await renderRouter(routes, { initialUrl: `/invite?token=${TOKEN}`, wrapper });
    await waitFor(() => expect(screen.getByTestId('invite-name')).toHaveDisplayValue('Anna Huber'));
    await fireEvent.press(screen.getByTestId('invite-accept'));
    expect(await screen.findByTestId('invite-accept-error')).toHaveTextContent(
      /This invitation is invalid, has expired or was already used\./,
    );
  });
});
