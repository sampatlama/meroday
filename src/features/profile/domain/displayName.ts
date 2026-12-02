import { z } from 'zod';

export const DISPLAY_NAME_MAX_LENGTH = 200;

/** Same normalisation as `private.clean_display_name` in the database. */
export function normalizeDisplayName(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** Validation for name forms. Messages are translation keys. */
export const displayNameSchema = z
  .string()
  .transform(normalizeDisplayName)
  .pipe(
    z
      .string()
      .min(1, 'validation.required')
      .max(DISPLAY_NAME_MAX_LENGTH, 'validation.tooLong')
      .refine((v) => !CONTROL_CHARS.test(v), 'validation.invalidName'),
  );
