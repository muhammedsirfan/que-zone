import { describe, expect, it } from 'vitest';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { buildValuesSchema, fieldKeyFromLabel, FieldDefinitionSchema, type FieldDefinition } from './fields';

const def = (over: Partial<FieldDefinition> & Pick<FieldDefinition, 'key' | 'type'>): FieldDefinition => ({
  id: crypto.randomUUID(),
  label: over.key,
  options: [],
  isRequired: false,
  isPublic: false,
  isActive: true,
  position: 0,
  serviceTypeId: null,
  fromBusinessType: false,
  ...over,
});

const defs = [
  def({ key: 'odometer', type: 'number', isRequired: true }),
  def({ key: 'fuel', type: 'select', options: ['Empty', 'Half', 'Full'] }),
  def({ key: 'bought', type: 'date' }),
  def({ key: 'warranty', type: 'boolean' }),
  def({ key: 'extras', type: 'text' }),
];

describe('buildValuesSchema', () => {
  const schema = buildValuesSchema(defs);

  it('accepts good values and keeps only what was given', () => {
    expect(
      schema.parse({ odometer: '120000', fuel: 'Half', bought: '2025-03-01', warranty: true, extras: ' ' }),
    ).toEqual({ odometer: 120000, fuel: 'Half', bought: '2025-03-01', warranty: true });
  });

  it('refuses a choice that is not an option', () => {
    expect(schema.safeParse({ odometer: 1, fuel: 'Quarter' }).success).toBe(false);
  });

  it.each(['abc', 'Infinity', NaN])('refuses %j as a number', (value) => {
    expect(schema.safeParse({ odometer: value }).success).toBe(false);
  });

  it('refuses an impossible date', () => {
    expect(schema.safeParse({ odometer: 1, bought: '2026-13-40' }).success).toBe(false);
  });

  it('refuses a key that has no definition', () => {
    expect(schema.safeParse({ odometer: 1, ghost: 'x' }).success).toBe(false);
  });

  it('asks for a required field', () => {
    const result = schema.safeParse({});
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ['odometer'],
      message: STRINGS.validation.required,
    });
  });

  it('treats an empty optional value as not given', () => {
    expect(schema.parse({ odometer: 5, fuel: '', extras: '' })).toEqual({ odometer: 5 });
  });
});

describe('fieldKeyFromLabel', () => {
  it('makes a lower snake case key', () => {
    expect(fieldKeyFromLabel('Odometer (km)', new Set())).toBe('odometer_km');
  });
  it('adds a number when the key is taken', () => {
    expect(fieldKeyFromLabel('Odometer', new Set(['odometer', 'odometer_2']))).toBe('odometer_3');
  });
  it('falls back to field for a label with no letters or digits', () => {
    expect(fieldKeyFromLabel('???', new Set())).toBe('field');
  });
});

describe('FieldDefinitionSchema', () => {
  it('needs options for a choice field', () => {
    expect(FieldDefinitionSchema.safeParse({ label: 'Fuel', type: 'select' }).success).toBe(false);
    expect(FieldDefinitionSchema.safeParse({ label: 'Fuel', type: 'select', options: ['A'] }).success).toBe(
      true,
    );
  });
});

describe('keys that are also names on every object', () => {
  it('never uses one as a field key', () => {
    expect(fieldKeyFromLabel('Constructor', new Set())).toBe('constructor_2');
    expect(fieldKeyFromLabel('toString', new Set())).toBe('tostring');
    expect(fieldKeyFromLabel('valueOf', new Set())).toBe('valueof');
  });

  it('does not see an inherited property as a given value', () => {
    const schema = buildValuesSchema([def({ key: 'constructor', type: 'text' })]);
    expect(schema.parse({})).toEqual({});
    const required = buildValuesSchema([def({ key: 'constructor', type: 'text', isRequired: true })]);
    expect(required.safeParse({}).success).toBe(false);
  });
});
