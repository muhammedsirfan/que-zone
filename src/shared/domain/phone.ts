import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js';

/** Normalises what staff typed into E.164, using the business country for local numbers. */
export function toE164(input: string, defaultCountry: string): string | null {
  const text = input.trim().replace(/^00/, '+');
  const phone = parsePhoneNumberFromString(text, defaultCountry as CountryCode);
  return phone?.isValid() ? phone.number : null;
}

/** A stored number spaced for reading ("+971 50 765 4321"). Links keep using the stored form. */
export function formatPhone(stored: string): string {
  return parsePhoneNumberFromString(stored)?.formatInternational() ?? stored;
}
