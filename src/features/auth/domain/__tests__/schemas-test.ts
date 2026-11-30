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
      signUpSchema.safeParse({ fullName: 'Anna Huber', email: 'a@b.at', password: 'correct-horse' })
        .success,
    ).toBe(true);
  });

  it('rejects passwords above the bcrypt limit', () => {
    const r = signUpSchema.safeParse({ fullName: 'A', email: 'a@b.at', password: 'x'.repeat(73) });
    expect(r.success).toBe(false);
  });

  it('requires matching passwords when resetting', () => {
    const r = newPasswordSchema.safeParse({ password: 'abcdefgh', confirmPassword: 'abcdefgX' });
    expect(r.success).toBe(false);
    if (!r.success)
      expect(fieldErrors(r.error)).toEqual({ confirmPassword: 'validation.passwordMismatch' });
  });
});
