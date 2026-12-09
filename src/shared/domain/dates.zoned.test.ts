import { describe, expect, it } from 'vitest';
import { fromZonedInput, toZonedInput } from './dates';

describe('date-time inputs in the business time zone', () => {
  it('reads the wall time of the business, not of the server', () => {
    expect(fromZonedInput('2026-03-05T10:00', 'Asia/Dubai').toISOString()).toBe('2026-03-05T06:00:00.000Z');
    expect(fromZonedInput('2026-03-05T10:00', 'Asia/Kolkata').toISOString()).toBe('2026-03-05T04:30:00.000Z');
  });
  it('follows daylight saving time', () => {
    expect(fromZonedInput('2026-07-01T10:00', 'Europe/London').toISOString()).toBe(
      '2026-07-01T09:00:00.000Z',
    );
    expect(fromZonedInput('2026-01-01T10:00', 'Europe/London').toISOString()).toBe(
      '2026-01-01T10:00:00.000Z',
    );
  });
  it('writes an instant back as the same wall time', () => {
    expect(toZonedInput(new Date('2026-03-05T20:30:00Z'), 'Asia/Kolkata')).toBe('2026-03-06T02:00');
    expect(toZonedInput(new Date('2026-03-05T20:00:00Z'), 'Asia/Dubai')).toBe('2026-03-06T00:00');
  });
});
