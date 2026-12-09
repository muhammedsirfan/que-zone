import { z } from 'zod';

/** The words a business can change (M11). Texts in STRINGS use tokens such as `{item}` or `{Items}`. */
export const WORD_KEYS = ['item', 'technician', 'repair', 'ticket'] as const;
export type WordKey = (typeof WORD_KEYS)[number];
export type Vocabulary = Record<WordKey, { one: string; many: string }>;

export const DEFAULT_VOCABULARY: Vocabulary = {
  item: { one: 'item', many: 'items' },
  technician: { one: 'technician', many: 'technicians' },
  repair: { one: 'repair', many: 'repairs' },
  ticket: { one: 'ticket', many: 'tickets' },
};

/** A word is shown as plain text, so refuse anything that looks like a token or markup. */
const word = (fallback: string) =>
  z
    .string()
    .trim()
    .min(1)
    .max(30)
    .regex(/^[^{}<>]+$/)
    .default(fallback);

const pair = (key: WordKey) =>
  z
    .object({
      one: word(DEFAULT_VOCABULARY[key].one),
      many: word(DEFAULT_VOCABULARY[key].many),
    })
    .prefault({});

export const VocabularySchema = z
  .object({
    item: pair('item'),
    technician: pair('technician'),
    repair: pair('repair'),
    ticket: pair('ticket'),
  })
  .prefault({});

const TOKEN = /\{(Item|Technician|Repair|Ticket)(s?)\}|\{(item|technician|repair|ticket)(s?)\}/g;

/** Replaces `{item}` / `{items}` / `{Item}` / `{Items}` (and the other three words) with the business's words. */
export function fill(text: string, vocabulary: Vocabulary): string {
  return text.replace(TOKEN, (_match, upper: string, upperS: string, lower: string, lowerS: string) => {
    const name = (upper ?? lower).toLowerCase() as WordKey;
    const plural = (upper ? upperS : lowerS) === 's';
    const value = plural ? vocabulary[name].many : vocabulary[name].one;
    return upper ? value.charAt(0).toUpperCase() + value.slice(1) : value;
  });
}
