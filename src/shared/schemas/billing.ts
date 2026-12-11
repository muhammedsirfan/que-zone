import { z } from 'zod';
import { VOICE_BILLING_MODES } from '@/shared/domain/enums';
import { STRINGS } from '@/shared/strings/en';
import { emptyAsUndefined } from './common';

/** Forms send checkboxes as 'on' or nothing. */
const checkbox = z.preprocess((value) => value === true || value === 'on' || value === 'true', z.boolean());
/** Money typed in main units (dirhams), stored in minor units (fils). */
const money = (max: number) =>
  z.coerce
    .number({ error: STRINGS.validation.required })
    .min(0, STRINGS.validation.notNegative)
    .max(max, STRINGS.validation.tooLarge)
    .transform((value) => Math.round(value * 100));

export const PlanFeaturesSchema = z
  .object({
    chat: z.boolean().default(false),
    /** The AI web call on the customer's tracking link (Standard and up, Q149). */
    voice: z.boolean().default(false),
    /** Real phone calls through the agent API (Premium, Q150; coming soon, Q153). */
    phone: z.boolean().default(false),
    reportsExport: z.boolean().default(false),
  })
  .prefault({});
export type PlanFeatures = z.infer<typeof PlanFeaturesSchema>;

export const PlanSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1, STRINGS.validation.required).max(40),
  description: z.string().trim().max(200).default(''),
  chat: checkbox.default(false),
  voice: checkbox.default(false),
  phone: checkbox.default(false),
  reportsExport: checkbox.default(false),
  isActive: checkbox.default(false),
  includedChats: z.coerce.number().int().min(0).max(100_000).default(0),
  includedVoiceMinutes: z.coerce.number().int().min(0).max(100_000).default(0),
  chatPrice: money(100).default(0.25),
});

export const BandSchema = z
  .object({
    id: emptyAsUndefined(z.uuid()),
    planId: z.uuid(),
    minStaff: z.coerce.number().int().min(1).max(10_000),
    maxStaff: z.coerce.number().int().min(1).max(10_000),
    monthlyPrice: money(1_000_000),
    isActive: checkbox.default(false),
  })
  .refine((band) => band.maxStaff >= band.minStaff, {
    path: ['maxStaff'],
    message: STRINGS.validation.maxBelowMin,
  });

export const StartSubscriptionSchema = z.object({
  planId: z.uuid({ error: STRINGS.validation.required }),
  bandId: z.uuid({ error: STRINGS.validation.required }),
  trialDays: z.coerce.number().int().min(0).max(90).default(14),
});

export const ChangePlanSchema = z.object({ planId: z.uuid(), bandId: z.uuid() });

export const ExtendTrialSchema = z.object({ days: z.coerce.number().int().min(1).max(90) });

export const VoiceSettingsSchema = z.object({
  voiceBillingMode: z.enum(VOICE_BILLING_MODES),
  voiceRate: money(1000),
  lowBalanceThreshold: money(1_000_000),
  autoBlock: checkbox.default(false),
  usageCap: emptyAsUndefined(money(1_000_000)),
});

/** Credit packs a company can buy, in AED (M34). */
export const CREDIT_PACKS = [100, 250, 500] as const;

export const TopUpSchema = z.object({
  amount: z.coerce
    .number({ error: STRINGS.validation.required })
    .positive()
    .max(100_000)
    .transform((value) => Math.round(value * 100)),
  note: emptyAsUndefined(z.string().trim().max(200)),
});
