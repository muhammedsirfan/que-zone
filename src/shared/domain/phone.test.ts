import { describe, expect, it } from 'vitest';
import { formatPhone, joinPhone, phoneCountries, splitPhone, toE164 } from './phone';

describe('toE164', () => {
  it('uses the business country for local numbers', () => {
    expect(toE164('050 123 4567', 'AE')).toBe('+971501234567');
    expect(toE164('98765 43210', 'IN')).toBe('+919876543210');
  });
  it('keeps international numbers whatever the business country', () => {
    expect(toE164('+91 98765 43210', 'AE')).toBe('+919876543210');
    expect(toE164('00971501234567', 'AE')).toBe('+971501234567');
  });
  it('rejects invalid input', () => {
    for (const bad of ['', 'abc', '123', '050 12']) expect(toE164(bad, 'AE')).toBeNull();
  });
});

describe('formatPhone', () => {
  it('spaces a stored number so it can be read aloud', () => {
    expect(formatPhone('+971507654321')).toBe('+971 50 765 4321');
  });
  it('shows what it cannot read as it is', () => {
    expect(formatPhone('unknown')).toBe('unknown');
  });
});

describe('joinPhone', () => {
  it.each([
    ['AE', '050 123 4567', '+971501234567'],
    ['AE', '501234567', '+971501234567'],
    ['IN', '98765 43210', '+919876543210'],
    ['GB', '07400 123456', '+447400123456'],
  ])('%s + %s → %s', (country, number, joined) => {
    expect(joinPhone(country, number)).toBe(joined);
  });

  it('keeps a number typed with its own code', () => {
    expect(joinPhone('AE', '+91 98765 43210')).toBe('+91 98765 43210');
  });

  it('sends an invalid number with the picked code, so the server refuses it with that country', () => {
    const joined = joinPhone('IN', '123');
    expect(joined).toBe('+91 123');
    expect(toE164(joined, 'AE')).toBeNull();
  });

  it('is empty when nothing was typed', () => {
    expect(joinPhone('AE', '  ')).toBe('');
  });
});

describe('splitPhone', () => {
  it('splits a stored number into its country and local form', () => {
    expect(splitPhone('+919876543210', 'AE')).toEqual({ country: 'IN', number: '098765 43210' });
    expect(splitPhone('+971501234567', 'IN')).toEqual({ country: 'AE', number: '050 123 4567' });
  });

  it('round-trips through joinPhone', () => {
    const { country, number } = splitPhone('+447400123456', 'AE');
    expect(joinPhone(country, number)).toBe('+447400123456');
  });

  it('starts on the business country when there is no number', () => {
    expect(splitPhone('', 'AE')).toEqual({ country: 'AE', number: '' });
  });
});

describe('phoneCountries', () => {
  it('lists countries with calling codes', () => {
    expect(phoneCountries()).toContainEqual({ code: 'AE', name: 'United Arab Emirates', dial: '971' });
  });
});
