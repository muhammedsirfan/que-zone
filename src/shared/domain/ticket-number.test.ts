import { describe, expect, it } from 'vitest';
import { formatTicketNumber } from './ticket-number';

describe('formatTicketNumber', () => {
  it('pads to six digits and grows beyond', () => {
    expect(formatTicketNumber('QZ', 123)).toBe('QZ-000123');
    expect(formatTicketNumber('AB', 1234567)).toBe('AB-1234567');
  });
});
