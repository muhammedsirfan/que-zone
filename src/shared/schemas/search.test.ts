import { describe, expect, it } from 'vitest';
import { TicketFilterSchema } from './search';

describe('ticket filters from an address', () => {
  it('ignores empty fields and reads checkboxes', () => {
    expect(TicketFilterSchema.parse({ q: '', stage: '', from: '', hold: 'on', open: '1' })).toEqual({
      hold: true,
      open: true,
    });
  });
  it('takes the first of a repeated field and reads the page marker', () => {
    expect(TicketFilterSchema.parse({ q: ['a', 'b'], before: '26' })).toEqual({ q: 'a', before: 26 });
  });
  it('refuses values that are not filters', () => {
    for (const bad of [
      { technician: 'x' },
      { from: '2026-13-01' },
      { before: '-1' },
      { q: 'x'.repeat(41) },
    ]) {
      expect(TicketFilterSchema.safeParse(bad).success).toBe(false);
    }
  });
});
