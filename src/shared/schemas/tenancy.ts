import { isSupportedCountry } from 'libphonenumber-js';
import { z } from 'zod';
import { DEFAULT_BRAND_COLOUR, isReadableOnWhite } from '@/shared/domain/colour';
import { VocabularySchema } from '@/shared/domain/vocabulary';
import { emptyAsUndefined, optionalText } from './common';
import { STRINGS } from '@/shared/strings/en';
import { VoiceConfigSchema } from './voice';

/** `z.url()` alone would also accept `javascript:` addresses. */
const webUrl = z.url({ protocol: /^https?$/ });
/** The page loads logos over https only (see the content security policy). */
const logoUrl = z.url({ protocol: /^https$/ });
const colour = z.string().regex(/^#[0-9a-f]{6}$/i);

/** `prefault` (not `default`) so that nested defaults are applied to a missing object. */
export const ServiceTypeSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(60),
  itemIdentifierLabel: z.string().trim().min(1).max(40),
});

export const AddServiceTypeSchema = z.object({
  name: z.string().trim().min(1).max(60),
  itemIdentifierLabel: z.string().trim().min(1).max(40),
  labelPresetId: z.uuid(),
  /** Copy the custom fields of a business type (M19). */
  fromBusinessType: emptyAsUndefined(z.uuid()),
});

export const BusinessSettingsSchema = z
  .object({
    photo: z
      .object({
        maxUploadBytes: z.number().int().positive().default(10_485_760),
        maxPerTicket: z.number().int().positive().default(20),
        maxLongEdgePx: z.number().int().positive().default(1600),
        allowedTypes: z.array(z.string()).default(['image/jpeg', 'image/png', 'image/webp']),
      })
      .prefault({}),
    statusPage: z
      .object({
        showExpectedDate: z.boolean().default(true),
        showItemSummary: z.boolean().default(true),
      })
      .prefault({}),
    vocabulary: VocabularySchema,
    /** Basis points, 500 = 5% (Q67, Q85). Copied onto each estimate when it is made. */
    tax: z.object({ rateBp: z.number().int().min(0).max(10_000).default(500) }).prefault({}),
    /** Which emails go to the customer (Q89). All on until the business switches one off. */
    notifications: z
      .object({
        ticketCreated: z.boolean().default(true),
        stageChanged: z.boolean().default(true),
        estimateReady: z.boolean().default(true),
        readyForPickup: z.boolean().default(true),
      })
      .prefault({}),
    /** The voice agent (M21, Q111). Saved by its own screen. */
    voice: VoiceConfigSchema,
    /** The welcome checklist (M23, Q126). Set when an admin skips it. */
    onboarding: z.object({ dismissedAt: z.string().optional() }).prefault({}),
  })
  .prefault({});

export const BrandingSchema = z
  .object({
    displayName: z.string().optional(),
    logoUrl: logoUrl.optional(),
    /** An uploaded logo in the public `brand-assets` bucket (M14). Wins over `logoUrl`. */
    logoPath: z
      .string()
      .regex(/^[0-9a-f-]{36}\/logo-[0-9a-f-]{36}\.(png|jpg)$/)
      .optional(),
    colors: z
      .object({
        primary: colour.default(DEFAULT_BRAND_COLOUR),
      })
      .prefault({}),
    contact: z
      .object({
        phone: z.string().optional(),
        email: z.email().optional(),
        address: z.string().optional(),
        website: webUrl.optional(),
      })
      .prefault({}),
  })
  .prefault({});

export const FeatureFlagsSchema = z
  .object({ customerStatusPage: z.boolean().default(true), photoUpload: z.boolean().default(true) })
  .prefault({});

const CURRENCIES = new Set(Intl.supportedValuesOf('currency'));

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const ticketPrefix = z.string().regex(/^[A-Z]{1,5}$/);

/** The settings screen, as one flat form. */
/** The business name: at least two letters. */
const businessName = z
  .string()
  .trim()
  .min(2, STRINGS.validation.nameTooShort)
  .max(120, STRINGS.validation.tooLong);

/** Name and contact details: the first setup step and the top of the settings screen (Q158). */
export const BusinessDetailsSchema = z.object({
  name: businessName,
  displayName: optionalText(120),
  phone: optionalText(40),
  email: emptyAsUndefined(z.email(STRINGS.validation.email).max(254)),
  address: optionalText(300),
});

/** The settings screen, as one flat form. Every rule says in words what is wrong. */
export const SettingsFormSchema = z.object({
  name: businessName,
  timezone: z.string().refine(isTimeZone, STRINGS.validation.choose),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .refine((c) => CURRENCIES.has(c), STRINGS.validation.currency),
  defaultCountry: z.string().trim().toUpperCase().refine(isSupportedCountry, STRINGS.validation.choose),
  ticketPrefix: z
    .string()
    .trim()
    .toUpperCase()
    .pipe(z.string().regex(/^[A-Z]{1,5}$/, STRINGS.validation.ticketPrefix)),
  displayName: optionalText(120),
  logoUrl: emptyAsUndefined(z.url({ protocol: /^https$/, error: STRINGS.validation.httpsLink })),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i, STRINGS.validation.choose)
    .refine(isReadableOnWhite, STRINGS.settings.colourTooPale),
  phone: optionalText(40),
  email: emptyAsUndefined(z.email(STRINGS.validation.email)),
  address: optionalText(300),
  website: emptyAsUndefined(z.url({ protocol: /^https?$/, error: STRINGS.validation.webLink })),
  customerStatusPage: z.boolean(),
  showItemSummary: z.boolean(),
  showExpectedDate: z.boolean(),
  photoUpload: z.boolean(),
  maxPerTicket: z.coerce
    .number({ error: STRINGS.validation.wholeNumber })
    .int(STRINGS.validation.wholeNumber)
    .min(1, STRINGS.validation.wholeNumber)
    .max(100, STRINGS.validation.wholeNumber),
  /** A percentage as typed, for example 5 or 7.5. Stored as basis points. */
  taxPercent: z.coerce
    .number({ error: STRINGS.validation.percent })
    .min(0, STRINGS.validation.percent)
    .max(100, STRINGS.validation.percent),
  notifyTicketCreated: z.boolean().default(true),
  notifyStageChanged: z.boolean().default(true),
  notifyEstimateReady: z.boolean().default(true),
  notifyReadyForPickup: z.boolean().default(true),
  vocabulary: VocabularySchema,
});

export const ProvisionBusinessSchema = z.object({
  /** A business type key (M19). Without one the product's two-type defaults are used (Q100). */
  template: z
    .string()
    .regex(/^[a-z][a-z0-9_]{1,40}$/)
    .optional(),
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(60),
  ticketPrefix: ticketPrefix.default('QZ'),
  timezone: z.string().min(1).default('Asia/Dubai'),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default('AED'),
  defaultCountry: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .default('AE'),
});

export type ProvisionBusinessInput = z.input<typeof ProvisionBusinessSchema>;
