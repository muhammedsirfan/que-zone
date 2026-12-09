import { describe, expect, it } from 'vitest';
import { parseSearchTerm } from './search-term';

describe('what was typed in the search box', () => {
  it('reads a full ticket number', () => {
    for (const typed of ['QZ-000123', 'qz123', 'T-123']) {
      expect(parseSearchTerm(typed, 'AE')).toEqual({ seq: 123 });
    }
  });
  it('treats a few digits as a ticket number only', () => {
    expect(parseSearchTerm('123', 'AE')).toEqual({ seq: 123 });
  });
  it('treats four or more digits as a ticket number or the end of a phone number', () => {
    expect(parseSearchTerm('000123', 'AE')).toEqual({ seq: 123, phoneEnd: '000123' });
  });
  it('normalises a local or international phone number', () => {
    expect(parseSearchTerm('050 123 4567', 'AE')).toMatchObject({ phone: '+971501234567' });
    expect(parseSearchTerm('+971 50 123-4567', 'AE')).toEqual({
      phone: '+971501234567',
      phoneEnd: '971501234567',
    });
    expect(parseSearchTerm('098765 43210', 'IN')).toMatchObject({ phone: '+919876543210' });
  });
  it('matches nothing for other text, and never produces an unsafe number', () => {
    expect(parseSearchTerm('laptop', 'AE')).toEqual({});
    expect(parseSearchTerm('9'.repeat(30), 'AE').seq).toBeUndefined();
  });
});
