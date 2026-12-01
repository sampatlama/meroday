import { fireEvent, render, screen } from '@testing-library/react-native';

import { useLocaleStore } from '@/shared/i18n';
import { zonedTimeToUtc } from '@/shared/utils/datetime';

import type { Shift } from '../../domain/types';
import { EmployeeStatisticsScreen } from '../EmployeeStatisticsScreen';

const v = (day: string, time: string) => zonedTimeToUtc(day, time).toISOString();

const shift = (id: string, start: string, end: string, breaks: Shift['breaks'] = []): Shift => ({
  id,
  scheduleId: 's',
  businessId: 'b',
  locationId: 'l',
  membershipId: 'me',
  positionId: null,
  startsAt: start,
  endsAt: end,
  notes: null,
  status: 'scheduled',
  breaks,
});

// Tue 1 Dec 2026: 08:00–16:30 with 30 min unpaid + 10 min paid break → 8:00 planned paid.
// Thu 3 Dec 2026: 22:00–06:00 overnight, no breaks → 8:00.
const mockShifts: Shift[] = [
  shift('a', v('2026-12-01', '08:00'), v('2026-12-01', '16:30'), [
    { startsAt: v('2026-12-01', '12:00'), endsAt: v('2026-12-01', '12:30'), isPaid: false },
    { startsAt: v('2026-12-01', '10:00'), endsAt: v('2026-12-01', '10:10'), isPaid: true },
  ]),
  shift('b', v('2026-12-03', '22:00'), v('2026-12-04', '06:00')),
];

jest.mock('../../hooks/useShifts', () => ({
  useShiftsBetween: () => ({ data: mockShifts, isPending: false, isError: false }),
}));

beforeAll(() => {
  jest.useFakeTimers({ now: new Date('2026-12-02T10:00:00Z') });
});
afterAll(() => jest.useRealTimers());
beforeEach(() => useLocaleStore.setState({ locale: 'en' }));

describe('EmployeeStatisticsScreen', () => {
  it('labels everything as planned, never as actual or payroll', async () => {
    await render(<EmployeeStatisticsScreen />);
    expect(screen.getByTestId('stats-disclaimer')).toHaveTextContent(/planned hours/i);
    expect(screen.getByTestId('stats-disclaimer')).toHaveTextContent(/not hours actually worked/i);
    expect(screen.queryByText(/actual hours|worked hours|wage|salary/i)).toBeNull();
  });

  it('shows planned paid time separately from scheduled (elapsed) time', async () => {
    await render(<EmployeeStatisticsScreen />);
    expect(screen.getByTestId('stat-planned-paid')).toHaveTextContent('16:00 h', { exact: false });
    expect(screen.getByTestId('stat-elapsed')).toHaveTextContent('16:30 h', { exact: false });
    expect(screen.getByTestId('stat-shift-count')).toHaveTextContent('2', { exact: false });
    expect(screen.getByTestId('breakdown-unpaid')).toHaveTextContent('− 0:30 h', { exact: false });
    expect(screen.getByTestId('breakdown-paid-breaks')).toHaveTextContent('0:10 h', {
      exact: false,
    });
    expect(screen.getByTestId('breakdown-on-task')).toHaveTextContent('15:50 h', { exact: false });
    expect(screen.getByTestId('stats-overnight')).toHaveTextContent('1', { exact: false });
  });

  it('switches to the month view', async () => {
    await render(<EmployeeStatisticsScreen />);
    await fireEvent.press(screen.getByText('Month'));
    expect(screen.getByTestId('stats-period-label')).toHaveTextContent('December 2026', {
      exact: false,
    });
    expect(screen.getByTestId('stat-planned-paid')).toHaveTextContent('16:00 h', { exact: false });
  });

  it('navigates to an earlier period and back', async () => {
    await render(<EmployeeStatisticsScreen />);
    await fireEvent.press(screen.getByTestId('stats-prev'));
    expect(screen.getByTestId('stats-empty')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('stats-current'));
    expect(screen.getByTestId('stat-planned-paid')).toHaveTextContent('16:00 h', { exact: false });
  });
});
