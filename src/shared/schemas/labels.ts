import { z } from 'zod';
import { LABEL_FIELDS } from '@/shared/domain/enums';
import { emptyAsUndefined } from './common';

const millimetres = z.coerce.number().positive().max(500);

export const QR_POSITIONS = ['left', 'top', 'right'] as const;
export const LABEL_BORDERS = ['none', 'thin', 'thick'] as const;
export const LABEL_ALIGNS = ['left', 'center'] as const;

/** Forms send checkboxes as 'on' or nothing. */
const checkbox = z.preprocess((value) => value === true || value === 'on' || value === 'true', z.boolean());

/**
 * How a label is laid out (spec §6.4). Stored in `label_presets.layout`; anything missing takes the
 * default, so rows saved before M16 (`{}`) still read.
 */
export const LabelLayoutSchema = z.object({
  qrPosition: z.enum(QR_POSITIONS).default('left'),
  showLogo: checkbox.default(false),
  border: z.enum(LABEL_BORDERS).default('none'),
  /** Blank space inside the cut line. */
  marginMm: z.coerce.number().min(0).max(10).default(1.5),
  /** Extra printed area outside the cut line, for printers that need it. */
  bleedMm: z.coerce.number().min(0).max(5).default(0),
  fontScale: z.coerce.number().min(0.5).max(2).default(1),
  align: z.enum(LABEL_ALIGNS).default('left'),
});
export type LabelLayout = z.infer<typeof LabelLayoutSchema>;

export const DEFAULT_LABEL_LAYOUT: LabelLayout = LabelLayoutSchema.parse({});

/** Reads a stored layout; a broken one falls back to the defaults rather than stopping printing. */
export function readLayout(stored: unknown): LabelLayout {
  const parsed = LabelLayoutSchema.safeParse(stored ?? {});
  return parsed.success ? parsed.data : DEFAULT_LABEL_LAYOUT;
}

export const LabelPresetSchema = z
  .object({
    id: emptyAsUndefined(z.uuid()),
    name: z.string().trim().min(1).max(60),
    widthMm: millimetres,
    heightMm: millimetres,
    qrSizeMm: millimetres,
    fields: z.array(z.enum(LABEL_FIELDS)),
    layout: LabelLayoutSchema.prefault({}),
  })
  .refine((p) => p.qrSizeMm <= Math.min(p.widthMm, p.heightMm), {
    path: ['qrSizeMm'],
    message: 'qr_too_big',
  });

export const ServiceTypePresetSchema = z.object({ serviceTypeId: z.uuid(), labelPresetId: z.uuid() });

/** Below this a phone camera may not read the code (PLAN R6). A warning, not a rule. */
export const MIN_READABLE_QR_MM = 15;
export const MAX_LABEL_COPIES = 20;
