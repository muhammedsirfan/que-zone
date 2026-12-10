import { describe, expect, it } from 'vitest';
import {
  daysBefore,
  daysBetween,
  dashboardViews,
  doNextOrder,
  greeting,
  trend,
  weekStart,
} from './dashboard';

describe('which dashboard a person sees', () => {
  it('reads permissions, not role names', () => {
    expect(dashboardViews({ userId: 'u1', permissions: {} })).toEqual({
      frontDesk: false,
      myJobs: false,
      shopFloor: false,
      health: false,
    });
    expect(dashboardViews({ userId: 'u1', permissions: { 'billing.read': 'all' } }).health).toBe(true);
    expect(
      dashboardViews({ userId: 'u1', permissions: { 'ticket.create': 'all', 'report.read': 'all' } })
        .frontDesk,
    ).toBe(false);
  });
});

describe('dashboard helpers', () => {
  it('compares with last week', () => {
    expect(trend(12, 9)).toEqual({ direction: 'up', change: 3 });
    expect(trend(4, 6)).toEqual({ direction: 'down', change: -2 });
    expect(trend(5, 5)).toEqual({ direction: 'flat', change: 0 });
  });

  it('greets by the time of day', () => {
    expect(greeting(5)).toBe('morning');
    expect(greeting(11)).toBe('morning');
    expect(greeting(12)).toBe('afternoon');
    expect(greeting(16)).toBe('afternoon');
    expect(greeting(17)).toBe('evening');
    expect(greeting(2)).toBe('evening');
  });

  it('starts the week on Monday', () => {
    expect(weekStart('2026-12-10')).toBe('2026-12-07'); // Thursday
    expect(weekStart('2026-12-07')).toBe('2026-12-07'); // Monday
    expect(weekStart('2026-12-13')).toBe('2026-12-07'); // Sunday
    expect(weekStart('2027-01-01')).toBe('2026-12-28'); // across a year
  });

  it('steps back whole days, across months', () => {
    expect(daysBefore('2026-12-10', 29)).toBe('2026-11-11');
    expect(daysBefore('2026-03-01', 1)).toBe('2026-02-28');
  });

  it('counts whole days between two dates', () => {
    expect(daysBetween('2026-12-01', '2026-12-10')).toBe(9);
    expect(daysBetween('2026-12-10', '2026-12-10')).toBe(0);
  });

  it('puts overdue jobs first, then the soonest due, then the oldest', () => {
    const t = (seq: number, expectedDate: string | null) => ({
      seq,
      expectedDate,
      closedAt: null,
      createdAt: new Date(Date.UTC(2026, 10, seq)),
    });
    const order = doNextOrder(
      [
        t(1, null),
        t(2, '2026-12-20'),
        t(3, '2026-12-01'),
        t(4, '2026-12-12'),
        t(5, null),
        t(6, '2026-11-01'),
      ],
      '2026-12-10',
    ).map((x) => x.seq);
    expect(order).toEqual([6, 3, 4, 2, 1, 5]);
  });
});
