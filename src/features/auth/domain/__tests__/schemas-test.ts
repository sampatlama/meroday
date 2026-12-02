import { fieldErrors, newPasswordSchema, signInSchema, signUpSchema } from '../schemas';

describe('auth form validation', () => {
  it('normalises the email', () => {
    const r = signInSchema.parse({ email: '  Anna.Huber@Example.AT ', password: 'x' });
    expect(r.email).toBe('anna.huber@example.at');
  });

  it('reports one translation key per invalid field', () => {
    const r = signUpSchema.safeParse({ fullName: ' ', email: 'not-an-email', password: 'short' });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(fieldErrors(r.error)).toEqual({
        fullName: 'validation.required',
        email: 'validation.email',
        password: 'validation.passwordLength',
      });
    }
  });

  it('accepts a valid registration', () => {
    expect(
      signUpSchema.safeParse({
        fullName: 'Anna Huber',
        email: 'a@b.at',
        password: 'Correct-Horse-9',
      }).success,
    ).toBe(true);
  });

  it.each([['correcthorse9'], ['CORRECTHORSE9'], ['CorrectHorse']])(
    'requires upper, lower and a digit like Supabase Auth (%s)',
    (password) => {
      const r = signUpSchema.safeParse({ fullName: 'A', email: 'a@b.at', password });
      expect(r.success).toBe(false);
      if (!r.success) expect(fieldErrors(r.error).password).toBe('validation.passwordComplexity');
    },
  );

  it('rejects passwords shorter than 10 characters', () => {
    const r = signUpSchema.safeParse({ fullName: 'A', email: 'a@b.at', password: 'Abcdef12' });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).password).toBe('validation.passwordLength');
  });

  it('rejects passwords above the bcrypt limit', () => {
    const r = signUpSchema.safeParse({ fullName: 'A', email: 'a@b.at', password: 'x'.repeat(73) });
    expect(r.success).toBe(false);
  });

  it('requires matching passwords when resetting', () => {
    const r = newPasswordSchema.safeParse({
      password: 'Abcdefgh12',
      confirmPassword: 'Abcdefgh1X',
    });
    expect(r.success).toBe(false);
    if (!r.success)
      expect(fieldErrors(r.error)).toEqual({ confirmPassword: 'validation.passwordMismatch' });
  });
});
