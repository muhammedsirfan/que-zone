import { z } from 'zod';
import { PREFERRED_LANGUAGES } from '@/shared/domain/enums';
import { STRINGS } from '@/shared/strings/en';
import { emptyAsUndefined } from './common';

export const CustomerSchema = z.object({
  fullName: z.string().trim().min(1, STRINGS.validation.required).max(120),
  phone: z.string().trim().min(1, STRINGS.validation.required).max(30),
  email: emptyAsUndefined(z.email(STRINGS.validation.email).max(254)),
  preferredLanguage: z.enum(PREFERRED_LANGUAGES).default('en'),
  recordingConsent: z.boolean().default(false),
});

export const UpdateCustomerSchema = CustomerSchema.extend({ id: z.uuid() });

export type CustomerInput = z.input<typeof CustomerSchema>;
