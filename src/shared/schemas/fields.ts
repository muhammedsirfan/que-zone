import { z } from 'zod';
import { CUSTOM_FIELD_TYPES } from '@/shared/domain/enums';
import { STRINGS } from '@/shared/strings/en';
import { emptyAsUndefined } from './common';

/** A custom field as the screens and the intake form see it (M11). */
export interface FieldDefinition {
  id: string;
  key: string;
  label: string;
  type: (typeof CUSTOM_FIELD_TYPES)[number];
  options: string[];
  isRequired: boolean;
  isPublic: boolean;
  isActive: boolean;
  position: number;
  /** Null: the field applies to every service type of the business. */
  serviceTypeId: string | null;
  /** Came with the business type (Q94): it can be hidden, not deleted. */
  fromBusinessType: boolean;
}

export type FieldValue = string | number | boolean;
export type FieldValues = Record<string, FieldValue>;

const label = z.string().trim().min(1, STRINGS.validation.required).max(60);
const options = z.array(z.string().trim().min(1).max(40)).max(20).default([]);

export const FieldDefinitionSchema = z
  .object({
    label,
    type: z.enum(CUSTOM_FIELD_TYPES),
    options,
    isRequired: z.boolean().default(false),
    isPublic: z.boolean().default(false),
    serviceTypeId: emptyAsUndefined(z.uuid()),
  })
  .superRefine((value, context) => {
    if (value.type === 'select' && value.options.length === 0) {
      context.addIssue({ code: 'custom', path: ['options'], message: STRINGS.validation.required });
    }
  });

/** What can change after creation: never the type or the key. */
export const FieldUpdateSchema = z.object({
  label,
  options,
  isRequired: z.boolean().default(false),
  isPublic: z.boolean().default(false),
});

/** A stored value as text for a screen: yes/no for booleans. */
export const formatFieldValue = (value: FieldValue): string =>
  typeof value === 'boolean' ? (value ? STRINGS.common.yes : STRINGS.common.no) : String(value);

/** Names every object already has (`constructor`, `valueOf`, …): a value is looked up by key, so never use one. */
const RESERVED = new Set(Object.getOwnPropertyNames(Object.prototype));

/** A key made from the label: lower snake case, unique among `taken`. */
export function fieldKeyFromLabel(text: string, taken: ReadonlySet<string>): string {
  const base =
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'field';
  if (!taken.has(base) && !RESERVED.has(base)) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base}_${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

const blankAsMissing = (value: unknown) =>
  value === null || (typeof value === 'string' && value.trim() === '') ? undefined : value;

function valueSchema(definition: FieldDefinition): z.ZodType<FieldValue | undefined> {
  switch (definition.type) {
    case 'text':
      return z.string().trim().max(500);
    case 'number':
      return z.preprocess(
        (value) => (typeof value === 'string' ? Number(value) : value),
        z.number().finite(),
      ) as z.ZodType<number>;
    case 'date':
      return z.iso.date(STRINGS.validation.date);
    case 'boolean':
      return z.boolean();
    case 'select':
      return z.string().refine((value) => definition.options.includes(value), STRINGS.validation.required);
  }
}

/**
 * The schema for the custom field values of one ticket. Strict: a key with no definition is refused. A blank
 * optional value is dropped, so only what was given is stored.
 */
export function buildValuesSchema(definitions: FieldDefinition[]) {
  const shape: Record<string, z.ZodType> = {};
  for (const definition of definitions) {
    shape[definition.key] = z.preprocess(blankAsMissing, valueSchema(definition).optional());
  }
  // Only the object's own keys count: `{}` must not look like it holds a value called `constructor`.
  const ownKeysOnly = (input: unknown) =>
    input && typeof input === 'object' ? Object.assign(Object.create(null), input) : input;
  const checked = z
    .object(shape)
    .strict()
    .superRefine((values, context) => {
      // Checked here, not per key: an absent key is skipped by the object parser.
      for (const definition of definitions) {
        const given = Object.hasOwn(values, definition.key) && values[definition.key] !== undefined;
        if (definition.isRequired && !given) {
          context.addIssue({ code: 'custom', path: [definition.key], message: STRINGS.validation.required });
        }
      }
    });
  return z.preprocess(ownKeysOnly, checked).transform((values): FieldValues => {
    const given = Object.entries(values as Record<string, unknown>).filter(
      ([, value]) => value !== undefined,
    );
    return Object.fromEntries(given) as FieldValues;
  });
}
