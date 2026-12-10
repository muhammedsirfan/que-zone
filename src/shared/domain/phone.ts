import {
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js';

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

export interface PhoneCountry {
  /** ISO country, for example "AE". */
  code: string;
  name: string;
  /** Calling code without the plus, for example "971". */
  dial: string;
}

/** Every country with its calling code, by name. Built on the server so the browser gets the same list. */
export function phoneCountries(): PhoneCountry[] {
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  return getCountries()
    .map((code) => ({
      code: code as string,
      name: names.of(code) ?? code,
      dial: getCountryCallingCode(code),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Joins the country picked and the number typed into one number for the server.
 * A number typed with its own "+" or "00" wins. A local number keeps its leading 0, so the
 * country's own rules decide whether it is a trunk prefix (UAE "050…") or part of the number.
 */
export function joinPhone(country: string, number: string): string {
  const text = number.trim();
  if (!text) return '';
  if (/^(\+|00)/.test(text)) return text;
  return toE164(text, country) ?? `+${getCountryCallingCode(country as CountryCode)} ${text}`;
}

/** Splits a stored E.164 number back into country and the number as people write it locally. */
export function splitPhone(stored: string, fallbackCountry: string): { country: string; number: string } {
  const phone = stored ? parsePhoneNumberFromString(stored) : undefined;
  if (!phone?.country) return { country: fallbackCountry, number: stored };
  return { country: phone.country, number: phone.formatNational() };
}
