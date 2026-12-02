import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { MembershipRole } from '@/features/businesses/domain/access';
import { useLocaleStore } from '@/shared/i18n';

import { ProfileView } from '../ProfileView';

let mockRole: MembershipRole = 'employee';
const mockSetLanguage = jest.fn();
const mockUpdateName = jest.fn();

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('@/features/auth/hooks/useAppAccess', () => ({
  useAppAccess: () => ({
    kind: 'ready',
    experience: mockRole === 'employee' ? 'employee' : 'manager',
    userId: 'u1',
    email: 'anna@example.at',
    membership: {
      id: 'm1',
      role: mockRole,
      businessId: 'b1',
      businessName: 'Gasthaus Linde',
      timezone: 'Europe/Vienna',
      locationId: mockRole === 'owner' ? null : 'l1',
      locationName: mockRole === 'owner' ? null : 'Villach',
    },
    memberships: [],
  }),
}));
jest.mock('@/features/auth/hooks/useMyProfile', () => ({
  useMyProfile: () => ({
    isPending: false,
    data: {
      id: 'u1',
      email: 'anna@example.at',
      fullName: 'Anna Huber',
      preferredLocale: 'en',
      avatarPath: null,
    },
  }),
}));
jest.mock('@/features/auth/hooks/useSignOut', () => ({
  useSignOut: () => ({ mutate: jest.fn(), isPending: false, isError: false }),
}));
jest.mock('@/features/dev-tools', () => ({ DevToolsSection: () => null }));
// The picture editor uses native image modules; covered by its own domain tests.
jest.mock('../AvatarEditor', () => {
  const { Text } = jest.requireActual('react-native');
  return { AvatarEditor: () => <Text testID="avatar-editor">avatar</Text> };
});
jest.mock('../EmploymentInfoSection', () => {
  const { Text } = jest.requireActual('react-native');
  return { EmploymentInfoSection: () => <Text testID="employment-section">employment</Text> };
});
jest.mock('../../hooks/useProfileActions', () => ({
  useSetLanguage: () => ({ mutate: mockSetLanguage, isError: false }),
  useUpdateMyName: () => ({
    mutate: mockUpdateName,
    reset: jest.fn(),
    isPending: false,
    error: null,
  }),
}));

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  useLocaleStore.setState({ locale: 'en' });
  mockSetLanguage.mockReset();
  mockUpdateName.mockReset();
});

describe('ProfileView', () => {
  it('shows the three settings areas and the picture editor to every role', async () => {
    for (const role of ['owner', 'manager', 'employee'] as const) {
      mockRole = role;
      const view = await render(<ProfileView />, { wrapper });
      expect(screen.getByText('Personal profile')).toBeOnTheScreen();
      expect(screen.getByTestId('employment-section')).toBeOnTheScreen();
      expect(screen.getByText('Account security')).toBeOnTheScreen();
      expect(screen.getByTestId('avatar-editor')).toBeOnTheScreen();
      await view.unmount();
    }
  });

  it('shows the employee name read-only, without any edit control', async () => {
    mockRole = 'employee';
    await render(<ProfileView />, { wrapper });
    expect(screen.getByTestId('profile-name')).toHaveTextContent('Anna Huber');
    expect(screen.queryByTestId('profile-edit-name')).toBeNull();
    expect(screen.queryByTestId('edit-name-input')).toBeNull();
    expect(screen.getByTestId('profile-name-locked')).toHaveTextContent(/managed by your business/);
  });

  it.each(['owner', 'manager'] as const)('lets a %s edit their own name', async (role) => {
    mockRole = role;
    await render(<ProfileView />, { wrapper });
    expect(screen.queryByTestId('profile-name-locked')).toBeNull();
    await fireEvent.press(screen.getByTestId('profile-edit-name'));
    await fireEvent.changeText(screen.getByTestId('edit-name-input'), '  Anna  Maria ');
    await fireEvent.press(screen.getByTestId('edit-name-save'));
    expect(mockUpdateName).toHaveBeenCalledWith('Anna Maria', expect.anything());
  });

  it('lets every role, including employees, change the language without approval', async () => {
    mockRole = 'employee';
    await render(<ProfileView />, { wrapper });
    await fireEvent.press(screen.getByText('Deutsch'));
    expect(mockSetLanguage).toHaveBeenCalledWith('de');
  });
});
