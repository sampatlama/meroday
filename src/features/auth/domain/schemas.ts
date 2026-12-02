import { z } from 'zod';

/**
 * Form validation. Error messages are translation keys, resolved in the UI.
 * These checks are for usability only; the backend validates everything again.
 */
/** Must match Supabase Auth: minimum length 10, lower- and uppercase letters and digits. */
export const PASSWORD_MIN_LENGTH = 10;
const PASSWORD_MAX_LENGTH = 72; // bcrypt limit used by Supabase Auth

const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'validation.required')
  .pipe(z.email('validation.email'));

const password = z
  .string()
  .min(PASSWORD_MIN_LENGTH, 'validation.passwordLength')
  .max(PASSWORD_MAX_LENGTH, 'validation.passwordTooLong')
  .refine(
    (v) => /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v),
    'validation.passwordComplexity',
  );

export const signInSchema = z.object({
  email,
  password: z.string().min(1, 'validation.required'),
});

export const signUpSchema = z.object({
  fullName: z.string().trim().min(1, 'validation.required').max(200, 'validation.tooLong'),
  email,
  password,
});

export const forgotPasswordSchema = z.object({ email });

/** A single email address (e.g. the address an invited employee verifies). */
export const emailAddressSchema = email;

/** The six-digit code from the sign-in email. Spaces are ignored. */
export const emailCodeSchema = z
  .string()
  .transform((v) => v.replace(/\s+/g, ''))
  .pipe(z.string().regex(/^\d{6}$/, 'validation.code'));

export const newPasswordSchema = z
  .object({ password, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: 'validation.passwordMismatch',
  });

export type SignInInput = z.infer<typeof signInSchema>;
export type SignUpInput = z.infer<typeof signUpSchema>;

/** Field → first error key, for showing one message per field. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.');
    if (key && !(key in result)) result[key] = issue.message;
  }
  return result;
}
