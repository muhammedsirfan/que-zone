import { describe, expect, it } from 'vitest';
import { ticketFlags } from './ticket-flags';

const base = { overdue: false, onHold: false, holdReason: null, priority: 'normal' };

describe('ticketFlags', () => {
  it('shows the most urgent flag and keeps the rest small', () => {
    const flags = ticketFlags({
      ...base,
      overdue: true,
      onHold: true,
      holdReason: 'waiting_parts',
      priority: 'high',
    });
    expect(flags.main?.key).toBe('overdue');
    expect(flags.rest.map((f) => f.key)).toEqual(['parts', 'high']);
  });

  it('tells waiting for parts apart from another hold', () => {
    expect(ticketFlags({ ...base, onHold: true, holdReason: 'customer' }).main?.key).toBe('hold');
    expect(ticketFlags({ ...base, onHold: true, holdReason: 'waiting_parts' }).main?.key).toBe('parts');
  });

  it('has nothing to say about a normal ticket on time', () => {
    expect(ticketFlags(base)).toEqual({ main: null, rest: [] });
  });

  it('ranks urgent above high above low', () => {
    expect(ticketFlags({ ...base, priority: 'urgent' }).main).toEqual({ key: 'urgent', tone: 'danger' });
    expect(ticketFlags({ ...base, priority: 'low' }).main).toEqual({ key: 'low', tone: 'neutral' });
  });
});
