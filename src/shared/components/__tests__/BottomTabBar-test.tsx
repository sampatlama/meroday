import { fireEvent, render, screen } from '@testing-library/react-native';
import type { BottomTabBarProps } from 'expo-router/js-tabs';

import { BottomTabBar } from '../navigation/BottomTabBar';

function makeProps(position: 'bottom' | 'left') {
  const routes = [
    { key: 'dashboard-1', name: 'dashboard' },
    { key: 'schedule-1', name: 'schedule' },
  ];
  const descriptors = Object.fromEntries(
    routes.map((r) => [
      r.key,
      {
        options: {
          title: r.name === 'dashboard' ? 'Overview' : 'Schedule',
          tabBarPosition: position,
        },
      },
    ]),
  );
  const navigateToTab = jest.fn();
  const emit = jest.fn(() => ({ defaultPrevented: false }));
  const props = {
    state: { index: 0, routes },
    descriptors,
    emitter: { emit },
    navigateToTab,
    insets: { top: 0, bottom: 0, left: 0, right: 0 },
  } as unknown as BottomTabBarProps;
  return { props, navigateToTab };
}

describe('BottomTabBar', () => {
  it.each(['bottom', 'left'] as const)(
    'renders tabs with selection and navigates (%s)',
    async (position) => {
      const { props, navigateToTab } = makeProps(position);
      await render(<BottomTabBar {...props} />);

      expect(screen.getByRole('tab', { name: /^Overview/ })).toBeSelected();
      await fireEvent.press(screen.getByRole('tab', { name: /^Schedule/ }));
      expect(navigateToTab).toHaveBeenCalledWith('schedule-1');
    },
  );

  it('shows the brand only in the sidebar layout', async () => {
    const { props } = makeProps('left');
    await render(<BottomTabBar {...props} />);
    expect(screen.getByText('Meroday', { includeHiddenElements: true })).toBeTruthy();

    const bottom = makeProps('bottom');
    await render(<BottomTabBar {...bottom.props} />);
    expect(screen.queryByText('Meroday', { includeHiddenElements: true })).toBeNull();
  });
});
