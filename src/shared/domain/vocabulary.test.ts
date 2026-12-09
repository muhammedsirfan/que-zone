import { describe, expect, it } from 'vitest';
import { DEFAULT_VOCABULARY, fill, fillDeep, VocabularySchema, type Vocabulary } from './vocabulary';

const vehicles: Vocabulary = {
  ...DEFAULT_VOCABULARY,
  item: { one: 'vehicle', many: 'vehicles' },
};

describe('fill', () => {
  it('capitalises the first letter for a capitalised token', () => {
    expect(fill('Add {Item}', DEFAULT_VOCABULARY)).toBe('Add Item');
  });

  it('uses the singular and plural of the business', () => {
    expect(fill('{Items} and {item}', vehicles)).toBe('Vehicles and vehicle');
  });

  it('leaves unknown tokens untouched', () => {
    expect(fill('Keep {foo}', DEFAULT_VOCABULARY)).toBe('Keep {foo}');
  });
});

describe('VocabularySchema', () => {
  it('defaults to the product words', () => {
    expect(VocabularySchema.parse({})).toEqual(DEFAULT_VOCABULARY);
  });

  it.each(['', 'x'.repeat(31), '{item}', '<b>'])('refuses %j', (bad) => {
    expect(VocabularySchema.safeParse({ item: { one: bad, many: 'ok' } }).success).toBe(false);
  });

  it('trims and accepts normal words', () => {
    const parsed = VocabularySchema.parse({ technician: { one: ' mechanic ', many: 'mechanics' } });
    expect(parsed.technician.one).toBe('mechanic');
  });
});

describe('fillDeep', () => {
  it('fills every nested text and keeps other tokens', () => {
    const result = fillDeep({ a: { b: 'Add {item} {n}' }, c: '{Tickets}' }, vehicles);
    expect(result).toEqual({ a: { b: 'Add vehicle {n}' }, c: 'Tickets' });
  });
});
