import { z } from 'zod';
import { STRINGS } from '@/shared/strings/en';

const optional = (schema: z.ZodType<string>) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

/** What the platform owner types to create a business and its first admin. */
export const CreateBusinessSchema = z.object({
  name: z.string().trim().min(2, STRINGS.validation.required).max(120),
  businessTypeId: z.uuid({ error: STRINGS.validation.required }),
  /** M20: the plan the company starts on. */
  planId: z.uuid({ error: STRINGS.validation.required }),
  bandId: z.uuid({ error: STRINGS.validation.required }),
  trialDays: z.coerce.number().int().min(0).max(90).default(14),
  adminName: z.string().trim().min(2, STRINGS.validation.required).max(120),
  adminEmail: z.string().trim().toLowerCase().pipe(z.email(STRINGS.validation.email)),
  timezone: optional(z.string().min(1)),
  currency: optional(
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/, STRINGS.validation.currency),
  ),
  defaultCountry: optional(
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/),
  ),
  ticketPrefix: optional(
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2,4}$/),
  ),
});
