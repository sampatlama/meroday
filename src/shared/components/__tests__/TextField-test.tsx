import { fireEvent, render, screen } from '@testing-library/react-native';

import { TextField } from '../TextField';

describe('TextField', () => {
  it('is labelled and reports text changes', async () => {
    const onChangeText = jest.fn();
    await render(<TextField label="E-Mail" onChangeText={onChangeText} helperText="Helper" />);
    await fireEvent.changeText(screen.getByLabelText('E-Mail'), 'anna@example.at');
    expect(onChangeText).toHaveBeenCalledWith('anna@example.at');
    expect(screen.getByText('Helper')).toBeOnTheScreen();
  });

  it('announces the error instead of the helper text', async () => {
    await render(<TextField label="E-Mail" helperText="Helper" errorText="Ungültig" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Ungültig');
    expect(screen.queryByText('Helper')).toBeNull();
  });

  it('toggles visibility of secure input', async () => {
    await render(<TextField label="Password" secureTextEntry value="secret" />);
    const input = screen.getByLabelText('Password');
    expect(input).toHaveProp('secureTextEntry', true);
    await fireEvent.press(screen.getByRole('button', { name: 'Show' }));
    expect(screen.getByLabelText('Password')).toHaveProp('secureTextEntry', false);
  });

  it('is not editable when disabled', async () => {
    await render(<TextField label="Name" disabled />);
    expect(screen.getByLabelText('Name')).toHaveProp('editable', false);
  });
});
