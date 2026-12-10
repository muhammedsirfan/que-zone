import { z } from 'zod';
import { CUSTOM_FIELD_TYPES } from '@/shared/domain/enums';
import { VocabularySchema, type Vocabulary } from '@/shared/domain/vocabulary';
import { STRINGS } from '@/shared/strings/en';
import { emptyAsUndefined } from './common';

/** A business type as the platform screens see it (spec §17). */
export interface BusinessType {
  id: string;
  key: string;
  name: string;
  description: string;
  vocabulary: Vocabulary;
  itemIdentifierLabel: string;
  serviceName: string;
  labelWidthMm: number;
  labelHeightMm: number;
  isActive: boolean;
  position: number;
}

export interface BusinessTypeField {
  id: string;
  key: string;
  label: string;
  type: (typeof CUSTOM_FIELD_TYPES)[number];
  options: string[];
  isRequired: boolean;
  isPublic: boolean;
  isActive: boolean;
  position: number;
}

const text = (max: number) => z.string().trim().min(1, STRINGS.validation.required).max(max);
const labelMm = z.coerce.number().min(10).max(200);

export const BusinessTypeSchema = z.object({
  id: emptyAsUndefined(z.uuid()),
  name: text(60),
  description: z.string().trim().max(200).default(''),
  itemIdentifierLabel: text(40),
  serviceName: text(60),
  labelWidthMm: labelMm,
  labelHeightMm: labelMm,
  vocabulary: VocabularySchema,
});

export const BusinessTypeFieldSchema = z
  .object({
    id: emptyAsUndefined(z.uuid()),
    businessTypeId: z.uuid(),
    label: text(60),
    type: z.enum(CUSTOM_FIELD_TYPES),
    options: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
    isRequired: z.boolean().default(false),
    isPublic: z.boolean().default(false),
  })
  .superRefine((value, context) => {
    if (value.type === 'select' && value.options.length === 0) {
      context.addIssue({ code: 'custom', path: ['options'], message: STRINGS.validation.required });
    }
  });
