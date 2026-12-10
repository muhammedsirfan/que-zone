import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VOCABULARY,
  fill,
  fillDeep,
  pluralOf,
  VocabularySchema,
  type Vocabulary,
} from './vocabulary';

describe('pluralOf', () => {
  it.each([
    ['mechanic', 'mechanics'],
    ['job card', 'job cards'],
    ['battery', 'batteries'],
    ['day', 'days'],
    ['box', 'boxes'],
    ['watch', 'watches'],
    ['bus', 'buses'],
    [' vehicle ', 'vehicles'],
  ])('%s → %s', (one, many) => {
    expect(pluralOf(one)).toBe(many);
  });
});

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

describe('fillDeep with lists', () => {
  it('keeps a list a list and fills each entry', () => {
    const result = fillDeep({ lines: ['One {item}', 'Two'], rows: [{ title: '{Tickets}' }] }, DEFAULT_VOCABULARY);
    expect(Array.isArray(result.lines)).toBe(true);
    expect(result.lines).toEqual(['One item', 'Two']);
    expect(result.rows[0]!.title).toBe('Tickets');
  });
});

describe('texts that name the words', () => {
  it('leave no default word behind when a business uses its own', async () => {
    const { STRINGS } = await import('@/shared/strings/en');
    const own: Vocabulary = {
      item: { one: 'gadget', many: 'gadgets' },
      technician: { one: 'fixer', many: 'fixers' },
      repair: { one: 'fix', many: 'fixes' },
      ticket: { one: 'jobcard', many: 'jobcards' },
    };
    const text = fillDeep(STRINGS, own);
    const sample = [
      text.resolution.returned_unrepaired,
      text.settings.region,
      text.settings.ticketPrefix,
      text.settings.prefixLocked,
      text.settings.photoUpload,
      text.tag.warn,
      text.labels.back,
      text.errors.QZ_PREFIX_LOCKED,
      text.errors.QZ_PHOTO_LIMIT,
    ];
    for (const line of sample)
      expect(line).not.toMatch(/(^|[^a-z])(ticket|item|technician|repair)s?([^a-z]|$)/i);
  });
});
