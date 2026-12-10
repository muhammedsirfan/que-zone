import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, isOverdue } from './dates';

describe('dates', () => {
  it('shows instants in the business time zone', () => {
    const instant = new Date('2026-01-01T22:30:00Z');
    expect(formatDateTime(instant, 'Asia/Dubai')).toContain('2 Jan 2026');
  });
  it('shows a calendar date without shifting it', () => {
    expect(formatDate('2026-03-05')).toBe('5 Mar 2026');
  });
});

describe('isOverdue (Q17)', () => {
  it('is overdue only before today and while open', () => {
    expect(isOverdue('2026-12-09', false, '2026-12-10')).toBe(true);
    expect(isOverdue('2026-12-10', false, '2026-12-10')).toBe(false);
    expect(isOverdue('2026-12-09', true, '2026-12-10')).toBe(false);
    expect(isOverdue(null, false, '2026-12-10')).toBe(false);
  });
});
