import { fireEvent, render, screen } from '@testing-library/react-native';

import { useLocaleStore } from '@/shared/i18n';

import { EmptyState } from '../states/EmptyState';
import { ErrorState } from '../states/ErrorState';
import { LoadingState } from '../states/LoadingState';

beforeEach(() => useLocaleStore.setState({ locale: 'en' }));

describe('state components', () => {
  it('LoadingState shows a translated default message', async () => {
    await render(<LoadingState />);
    expect(screen.getByLabelText('Loading…')).toBeBusy();
  });

  it('LoadingState follows the current language', async () => {
    useLocaleStore.setState({ locale: 'de' });
    await render(<LoadingState />);
    expect(screen.getByText('Wird geladen…')).toBeOnTheScreen();
  });

  it('EmptyState renders title, message and action', async () => {
    const onPress = jest.fn();
    await render(
      <EmptyState title="No shifts" message="Nothing planned" action={{ label: 'Add', onPress }} />,
    );
    expect(screen.getByText('No shifts')).toBeOnTheScreen();
    expect(screen.getByText('Nothing planned')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    expect(onPress).toHaveBeenCalled();
  });

  it('ErrorState uses default copy and calls retry', async () => {
    const onRetry = jest.fn();
    await render(<ErrorState onRetry={onRetry} />);
    expect(screen.getByText('Something went wrong')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('ErrorState hides the retry button without a handler', async () => {
    await render(<ErrorState title="Custom" />);
    expect(screen.getByText('Custom')).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
