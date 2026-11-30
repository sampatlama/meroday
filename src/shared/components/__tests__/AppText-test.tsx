import { render, screen } from '@testing-library/react-native';

import { AppText } from '../AppText';

describe('AppText', () => {
  it('renders its children', async () => {
    await render(<AppText variant="title">Meroday</AppText>);
    expect(screen.getByText('Meroday')).toBeTruthy();
  });
});
