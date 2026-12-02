import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { parseSupportEmail, supportMailto } from '@/shared/constants/legal';
import { useLocaleStore } from '@/shared/i18n';

import { SupportContact } from '../SupportContact';

beforeEach(() => useLocaleStore.setState({ locale: 'en' }));

describe('support email configuration', () => {
  it('accepts valid addresses and normalises them', () => {
    expect(parseSupportEmail(' Help@Example.TEST ')).toBe('help@example.test');
  });
  it('falls back to empty for missing or invalid values', () => {
    expect(parseSupportEmail(undefined)).toBe('');
    expect(parseSupportEmail('')).toBe('');
    expect(parseSupportEmail('not-an-email')).toBe('');
    expect(parseSupportEmail('a@b.test?bcc=x@y.test')).toBe('');
    expect(parseSupportEmail('javascript:alert(1)')).toBe('');
  });
  it('builds an encoded mailto link', () => {
    expect(supportMailto('help@example.test')).toBe('mailto:help@example.test');
    expect(supportMailto('help@example.test', 'Konto & Löschung')).toBe(
      'mailto:help@example.test?subject=Konto%20%26%20L%C3%B6schung',
    );
  });
});

describe('SupportContact', () => {
  it('opens the mail app with the subject', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<SupportContact testID="s" email="help@example.test" subject="Hi there" />);
    expect(screen.getByTestId('s-link')).toHaveTextContent(/help@example\.test/);
    await fireEvent.press(screen.getByTestId('s-link'));
    expect(open).toHaveBeenCalledWith('mailto:help@example.test?subject=Hi%20there');
  });
  it('shows a fallback instead of a broken link when unset', async () => {
    await render(<SupportContact testID="s" email="" />);
    expect(screen.queryByTestId('s-link')).toBeNull();
    expect(screen.getByTestId('s-fallback')).toHaveTextContent(/contact the business/);
  });
});
