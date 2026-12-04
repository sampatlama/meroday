import { fireEvent, render, screen } from '@testing-library/react-native';

import { useLocaleStore } from '@/shared/i18n';

import { buildTeamOverview, type TeamMember } from '../../domain/teamStatus';
import { LiveTeamScreen } from '../LiveTeamScreen';

const mockNow = new Date('2026-12-04T10:00:00Z'); // 11:00 in Vienna
const mockTz = 'Europe/Vienna';

const m = (id: string, name: string | null, shifts: TeamMember['shifts']): TeamMember => ({
  membershipId: id,
  fullName: name,
  role: 'employee',
  avatarPath: null,
  shifts,
});
const s = (
  startsAt: string,
  endsAt: string,
  breaks: TeamMember['shifts'][number]['breaks'] = [],
) => ({
  id: `${startsAt}`,
  startsAt,
  endsAt,
  locationName: 'Villach',
  breaks,
});

let mockMembers: TeamMember[] = [];
let mockState: { isPending: boolean; isError: boolean } = { isPending: false, isError: false };

jest.mock('../../hooks/useTeamStatus', () => ({
  useTeamStatus: () => ({
    query: { ...mockState, data: { members: mockMembers }, error: null, refetch: jest.fn() },
    overview:
      mockState.isPending || mockState.isError
        ? undefined
        : // eslint-disable-next-line @typescript-eslint/no-require-imports
          require('../../domain/teamStatus').buildTeamOverview(mockMembers, mockNow, mockTz),
    now: mockNow,
    timeZone: mockTz,
    connection: 'live',
  }),
}));
jest.mock('@/features/profile', () => ({ useAvatarUrls: () => ({ data: {} }) }));
jest.mock('@/features/auth/hooks/useAppAccess', () => ({
  useActiveMembership: () => ({ id: 'me', role: 'employee', businessId: 'b', timezone: mockTz }),
}));

beforeEach(() => {
  useLocaleStore.setState({ locale: 'en' });
  mockState = { isPending: false, isError: false };
});

describe('LiveTeamScreen', () => {
  it('groups members by status with counts and times', async () => {
    mockMembers = [
      m('me', 'Sam', [
        s('2026-12-04T07:00:00Z', '2026-12-04T15:00:00Z', [
          { startsAt: '2026-12-04T09:45:00Z', endsAt: '2026-12-04T10:15:00Z' },
        ]),
      ]),
      m('u', 'Anna', [s('2026-12-04T16:00:00Z', '2026-12-04T21:00:00Z')]),
      m('o', null, [s('2026-12-05T07:00:00Z', '2026-12-05T15:00:00Z')]),
      m('x', 'Ben', []),
    ];
    expect(buildTeamOverview(mockMembers, mockNow, mockTz).total).toBe(4);
    await render(<LiveTeamScreen />);

    expect(screen.getByTestId('live-indicator-live')).toBeOnTheScreen();
    expect(screen.getByLabelText('Working now: 1')).toBeOnTheScreen();
    expect(screen.getByLabelText('Starting later today: 1')).toBeOnTheScreen();
    expect(screen.getByLabelText('Off duty: 2')).toBeOnTheScreen();
    expect(screen.getByLabelText('Team members: 4')).toBeOnTheScreen();

    expect(screen.getByText('Sam (You)')).toBeOnTheScreen();
    // Shift progress ring only around people who are working.
    expect(
      screen.getByTestId('live-team-ring-me', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(screen.queryByTestId('live-team-ring-u', { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText('Employee · 08:00–16:00 · Villach')).toBeOnTheScreen();
    expect(screen.getByText('Break until 11:15')).toBeOnTheScreen();
    expect(screen.getByText('Employee · 17:00–22:00 · Villach')).toBeOnTheScreen();
    expect(screen.getByText('Employee · Next shift tomorrow, 08:00')).toBeOnTheScreen();
    expect(screen.getByText('Unnamed member')).toBeOnTheScreen();
    expect(screen.getByText('Employee · No upcoming shift scheduled')).toBeOnTheScreen();
    // Never claims physical attendance.
    expect(screen.queryByText(/clocked|checked in|present|attendance/i)).toBeNull();
  });

  it('shows an empty state when nobody is working or starting today', async () => {
    mockMembers = [m('x', 'Ben', [])];
    await render(<LiveTeamScreen />);
    expect(screen.getByTestId('live-team-empty')).toBeOnTheScreen();
    expect(screen.getByText('Off duty (1)')).toBeOnTheScreen();
  });

  it('offers search for larger teams', async () => {
    mockMembers = Array.from({ length: 9 }, (_, i) =>
      m(`m${i}`, `Person ${i}`, [s('2026-12-04T07:00:00Z', '2026-12-04T15:00:00Z')]),
    );
    await render(<LiveTeamScreen />);
    await fireEvent.changeText(screen.getByTestId('live-team-search'), 'Person 3');
    expect(screen.getByText('Person 3')).toBeOnTheScreen();
    expect(screen.queryByText('Person 4')).toBeNull();
  });

  it('shows loading skeletons and a retryable error', async () => {
    mockState = { isPending: true, isError: false };
    const view = await render(<LiveTeamScreen />);
    expect(screen.queryByLabelText(/Working now/)).toBeNull();
    mockState = { isPending: false, isError: true };
    await view.rerender(<LiveTeamScreen />);
    expect(screen.getByRole('button', { name: /try again|retry/i })).toBeOnTheScreen();
  });
});
