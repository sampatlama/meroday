import { z } from 'zod';

export const INDUSTRIES = [
  'hospitality',
  'retail',
  'healthcare',
  'cleaning',
  'logistics',
  'manufacturing',
  'services',
  'other',
] as const;
export type Industry = (typeof INDUSTRIES)[number];

export const DEFAULT_COUNTRY = 'AT';
export const DEFAULT_TIMEZONE = 'Europe/Vienna';

export const businessBasicsSchema = z.object({
  name: z.string().trim().min(1, 'validation.required').max(200, 'validation.tooLong'),
  industry: z.enum(INDUSTRIES, 'validation.selectIndustry'),
});

export const businessAddressSchema = z.object({
  streetAddress: z.string().trim().min(1, 'validation.required').max(200, 'validation.tooLong'),
  // Austrian postal codes have exactly four digits.
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'validation.postalCodeAt'),
  city: z.string().trim().min(1, 'validation.required').max(100, 'validation.tooLong'),
});

export const locationSchema = z.object({
  name: z.string().trim().min(1, 'validation.required').max(200, 'validation.tooLong'),
  address: z.string().trim().max(500, 'validation.tooLong'),
});

export type BusinessBasics = z.infer<typeof businessBasicsSchema>;
export type BusinessAddress = z.infer<typeof businessAddressSchema>;
export type LocationInput = z.infer<typeof locationSchema>;

export interface CreateBusinessInput extends BusinessBasics, BusinessAddress {
  countryCode: string;
  timezone: string;
}

export function formatAddress(a: BusinessAddress): string {
  return `${a.streetAddress.trim()}, ${a.postalCode.trim()} ${a.city.trim()}`;
}
