import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import type { AppAccess } from '@/features/auth/hooks/useAppAccess';
import type { MembershipSummary } from '@/features/businesses/domain/access';
import { usePendingInviteStore } from '@/features/invitations/store/pendingInviteStore';
import { useLocaleStore } from '@/shared/i18n';

/**
 * Renders the real route tree from `src/app`. Access (session + server memberships) is
 * controlled through a mocked `useAppAccess`, so these tests verify routing and guards;
 * the server-side rules are covered by the database and integration tests.
 */
let mockAccess: AppAccess = { kind: 'loading' };
jest.mock('@/features/auth/hooks/useAppAccess', () => ({
  useAppAccess: () => mockAccess,
  useActiveMembership: () =>
    mockAccess.kind === 'ready' || mockAccess.kind === 'needsLocation'
      ? mockAccess.membership
      : null,
}));

const APP_DIR = './src/app';

const membership = (role: MembershipSummary['role']): MembershipSummary => ({
  id: `m-${role}`,
  role,
  businessId: 'b1',
  businessName: 'Gasthaus Linde',
  timezone: 'Europe/Vienna',
  locationId: null,
  locationName: null,
});

const ready = (role: MembershipSummary['role']): AppAccess => ({
  kind: 'ready',
  membership: membership(role),
  experience: role === 'employee' ? 'employee' : 'manager',
  userId: 'u1',
  email: 'user@example.test',
  memberships: [membership(role)],
});

const noBusiness: AppAccess = {
  kind: 'noBusiness',
  userId: 'u1',
  email: 'user@example.test',
  memberships: [],
};

beforeEach(() => {
  useLocaleStore.setState({ locale: 'en' });
  usePendingInviteStore.setState({ token: null, hydrated: true });
});

describe('signed out', () => {
  beforeEach(() => {
    mockAccess = { kind: 'signedOut' };
  });

  it('starts at sign-in', async () => {
    const router = await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(router.getPathname()).toBe('/sign-in');
    expect(screen.getByTestId('screen-sign-in')).toBeOnTheScreen();
  });

  it('can reach registration and password reset', async () => {
    const router = await renderRouter(APP_DIR, { initialUrl: '/sign-in' });
    await fireEvent.press(screen.getByTestId('go-sign-up'));
    expect(router.getPathname()).toBe('/sign-up');
    await renderRouter(APP_DIR, { initialUrl: '/forgot-password' });
    expect(screen.getByTestId('screen-forgot-password')).toBeOnTheScreen();
  });

  it('cannot open the manager or employee areas', async () => {
    let router = await renderRouter(APP_DIR, { initialUrl: '/manager/dashboard' });
    expect(router.getPathname()).toBe('/sign-in');
    router = await renderRouter(APP_DIR, { initialUrl: '/employee/home' });
    expect(router.getPathname()).toBe('/sign-in');
  });

  it('can open an invitation link', async () => {
    const router = await renderRouter(APP_DIR, { initialUrl: '/invite?token=nope' });
    expect(router.getPathname()).toBe('/invite');
    expect(screen.getByTestId('screen-invite-invalid')).toBeOnTheScreen();
  });

  it('shows a loading state while the session is restored', async () => {
    mockAccess = { kind: 'loading' };
    await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(screen.getByRole('progressbar')).toBeOnTheScreen();
  });
});

describe('onboarding', () => {
  it('sends a user without a business to onboarding', async () => {
    mockAccess = noBusiness;
    const router = await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(router.getPathname()).toBe('/onboarding');
    await fireEvent.press(screen.getByTestId('onboarding-create'));
    expect(router.getPathname()).toBe('/onboarding/business');
  });

  it('resumes at the location step for an owner without locations', async () => {
    mockAccess = { ...ready('owner'), kind: 'needsLocation' } as AppAccess;
    const router = await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(router.getPathname()).toBe('/onboarding/location');
  });

  it('keeps signed-in users out of sign-in', async () => {
    mockAccess = noBusiness;
    const router = await renderRouter(APP_DIR, { initialUrl: '/sign-in' });
    expect(router.getPathname()).toBe('/onboarding');
  });
});

describe('role-based navigation', () => {
  it.each(['owner', 'manager'] as const)('%s gets the manager tabs', async (role) => {
    mockAccess = ready(role);
    const router = await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(router.getPathname()).toBe('/manager/dashboard');
    for (const [tab, path] of [
      ['schedule', '/manager/schedule'],
      ['employees', '/manager/employees'],
      ['profile', '/manager/profile'],
    ] as const) {
      await fireEvent.press(screen.getByTestId(`tab-${tab}`));
      expect(router.getPathname()).toBe(path);
    }
  });

  it('employee gets the employee tabs and cannot open manager routes', async () => {
    mockAccess = ready('employee');
    let router = await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(router.getPathname()).toBe('/employee/home');
    for (const [tab, path] of [
      ['shifts', '/employee/shifts'],
      ['statistics', '/employee/statistics'],
      ['profile', '/employee/profile'],
    ] as const) {
      await fireEvent.press(screen.getByTestId(`tab-${tab}`));
      expect(router.getPathname()).toBe(path);
    }
    router = await renderRouter(APP_DIR, { initialUrl: '/invite-member' });
    expect(router.getPathname()).toBe('/employee/home');
  });

  it('employee can open shift details and the calendar export; managers cannot', async () => {
    mockAccess = ready('employee');
    let router = await renderRouter(APP_DIR, { initialUrl: '/shift/s1' });
    expect(router.getPathname()).toBe('/shift/s1');
    expect(screen.getByTestId('screen-shift-detail')).toBeOnTheScreen();

    router = await renderRouter(APP_DIR, { initialUrl: '/employee/shifts' });
    await fireEvent.press(screen.getByTestId('open-calendar-sync'));
    expect(router.getPathname()).toBe('/calendar-sync');
    expect(screen.getByTestId('screen-calendar-sync')).toBeOnTheScreen();

    mockAccess = ready('manager');
    router = await renderRouter(APP_DIR, { initialUrl: '/calendar-sync' });
    expect(router.getPathname()).toBe('/manager/dashboard');
  });

  it.each([
    ['owner', '/manager/dashboard'],
    ['manager', '/manager/dashboard'],
    ['employee', '/employee/home'],
  ] as const)('%s can open Live Team from the home screen', async (role, home) => {
    mockAccess = ready(role);
    const router = await renderRouter(APP_DIR, { initialUrl: home });
    await fireEvent.press(screen.getByTestId('live-team-card'));
    expect(router.getPathname()).toBe('/live-team');
    expect(screen.getByTestId('screen-live-team')).toBeOnTheScreen();
  });

  it('Live Team is not reachable without a business', async () => {
    mockAccess = noBusiness;
    const router = await renderRouter(APP_DIR, { initialUrl: '/live-team' });
    expect(router.getPathname()).not.toBe('/live-team');
  });

  it('manager can open the invite screen from the team tab', async () => {
    mockAccess = ready('manager');
    const router = await renderRouter(APP_DIR, { initialUrl: '/manager/employees' });
    await fireEvent.press(screen.getByTestId('team-invite'));
    expect(router.getPathname()).toBe('/invite-member');
  });

  it('leaves the app area when the session ends', async () => {
    mockAccess = ready('manager');
    const router = await renderRouter(APP_DIR, { initialUrl: '/manager/profile' });
    mockAccess = { kind: 'signedOut' };
    await act(async () => {
      // Any store update re-renders the navigator with the new access.
      useLocaleStore.setState({ locale: 'de' });
    });
    expect(router.getPathname()).toBe('/sign-in');
  });

  it('continues a pending invitation after sign-in', async () => {
    mockAccess = ready('employee');
    usePendingInviteStore.setState({ token: 'f'.repeat(64), hydrated: true });
    const router = await renderRouter(APP_DIR, { initialUrl: '/' });
    expect(router.getPathname()).toBe('/invite');
  });
});
