import { z } from 'zod';

/** `prefault` (not `default`) so that nested defaults are applied to a missing object. */
export const ServiceTypeSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(60),
  itemIdentifierLabel: z.string().trim().min(1).max(40),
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
  })
  .prefault({});

export const BrandingSchema = z
  .object({
    displayName: z.string().optional(),
    logoUrl: z.url().optional(),
    colors: z
      .object({
        primary: z
          .string()
          .regex(/^#[0-9a-f]{6}$/i)
          .default('#1d4ed8'),
      })
      .prefault({}),
    contact: z
      .object({
        phone: z.string().optional(),
        email: z.email().optional(),
        address: z.string().optional(),
        website: z.url().optional(),
      })
      .prefault({}),
  })
  .prefault({});

export const FeatureFlagsSchema = z
  .object({ customerStatusPage: z.boolean().default(true), photoUpload: z.boolean().default(true) })
  .prefault({});

export const ProvisionBusinessSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    .max(60),
  ticketPrefix: z
    .string()
    .regex(/^[A-Z]{1,5}$/)
    .default('QZ'),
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
