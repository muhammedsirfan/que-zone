import { z } from 'zod';
import { LABEL_FIELDS } from '@/shared/domain/enums';
import { emptyAsUndefined } from './common';

const millimetres = z.coerce.number().positive().max(500);

export const LabelPresetSchema = z
  .object({
    id: emptyAsUndefined(z.uuid()),
    name: z.string().trim().min(1).max(60),
    widthMm: millimetres,
    heightMm: millimetres,
    qrSizeMm: millimetres,
    fields: z.array(z.enum(LABEL_FIELDS)),
  })
  .refine((p) => p.qrSizeMm <= Math.min(p.widthMm, p.heightMm), {
    path: ['qrSizeMm'],
    message: 'qr_too_big',
  });

export const ServiceTypePresetSchema = z.object({ serviceTypeId: z.uuid(), labelPresetId: z.uuid() });

/** Below this a phone camera may not read the code (PLAN R6). A warning, not a rule. */
export const MIN_READABLE_QR_MM = 15;
export const MAX_LABEL_COPIES = 20;
