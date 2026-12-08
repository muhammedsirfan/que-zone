import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime } from './dates';

describe('dates', () => {
  it('shows instants in the business time zone', () => {
    const instant = new Date('2026-01-01T22:30:00Z');
    expect(formatDateTime(instant, 'Asia/Dubai')).toContain('2 Jan 2026');
  });
  it('shows a calendar date without shifting it', () => {
    expect(formatDate('2026-03-05')).toBe('5 Mar 2026');
  });
});
