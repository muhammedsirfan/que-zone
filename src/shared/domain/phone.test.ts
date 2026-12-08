import { describe, expect, it } from 'vitest';
import { toE164 } from './phone';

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
