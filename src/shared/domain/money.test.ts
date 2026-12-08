import { describe, expect, it } from 'vitest';
import { formatMoney, minorDigits, toMinor } from './money';

describe('money', () => {
  it('knows the decimals of each currency', () => {
    expect(minorDigits('AED')).toBe(2);
    expect(minorDigits('KWD')).toBe(3);
  });
  it('converts decimal text to minor units without floating point errors', () => {
    expect(toMinor('19.99', 'AED')).toBe(1999);
    expect(toMinor('1.005', 'KWD')).toBe(1005);
    expect(toMinor('100', 'INR')).toBe(10000);
  });
  it('rejects negative, malformed or over-precise amounts', () => {
    for (const bad of ['-1', 'abc', '', '1.234']) expect(toMinor(bad, 'AED')).toBeNull();
  });
  it('formats', () => {
    expect(formatMoney(1999, 'AED')).toMatch(/19\.99/);
  });
});
