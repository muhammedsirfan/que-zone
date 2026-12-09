import { toE164 } from './phone';

/** What a search term may match. All parts that are set are alternatives. */
export interface SearchTerm {
  /** The number of a ticket. */
  seq?: number;
  /** A whole phone number in E.164. */
  phone?: string;
  /** The last digits of a phone number. */
  phoneEnd?: string;
}

// Longer digit runs cannot be a ticket number and would overflow the database column.
const asSeq = (digits: string) => (digits.length <= 12 ? Number(digits) : undefined);

const withoutEmpty = (term: SearchTerm): SearchTerm =>
  Object.fromEntries(Object.entries(term).filter(([, value]) => value !== undefined));

/**
 * The search box takes a ticket number or a phone number (PLAN §10.1). Digits alone can be either, so both
 * are looked up (Q41).
 */
export function parseSearchTerm(input: string, country: string): SearchTerm {
  const text = input.trim();
  const numbered = /^[A-Za-z]{1,5}-?(\d+)$/.exec(text);
  if (numbered) return withoutEmpty({ seq: asSeq(numbered[1]!) });
  if (!/^\+?[\d\s().-]+$/.test(text)) return {};
  const digits = text.replace(/\D/g, '');
  return withoutEmpty({
    seq: text.startsWith('+') ? undefined : asSeq(digits),
    phone: toE164(text, country) ?? undefined,
    phoneEnd: digits.length >= 4 ? digits : undefined,
  });
}
