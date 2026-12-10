import { describe, expect, it } from 'vitest';
import { bucketsOf, bucketStart, bucketUnit, csvField, median, percent, resolveRange } from './rules';

describe('report range', () => {
  it('defaults to the last 30 days, orders the ends and caps a year', () => {
    expect(resolveRange({}, '2026-12-10')).toEqual({ from: '2026-11-11', to: '2026-12-10', days: 30 });
    expect(resolveRange({ from: '2026-12-10', to: '2026-12-01' }, '2026-12-10')).toMatchObject({
      from: '2026-12-01',
      to: '2026-12-10',
    });
    expect(resolveRange({ from: '2020-01-01', to: '2026-12-10' }, '2026-12-10').days).toBe(366);
  });
});

describe('buckets', () => {
  it('picks the unit by length and starts weeks on Monday', () => {
    expect([bucketUnit(31), bucketUnit(32), bucketUnit(121)]).toEqual(['day', 'week', 'month']);
    expect(bucketStart('2026-12-10', 'week')).toBe('2026-12-07'); // a Thursday → Monday
    expect(bucketStart('2026-12-10', 'month')).toBe('2026-12-01');
  });

  it('lists every bucket of the range, empty ones included', () => {
    const range = { from: '2026-10-15', to: '2026-12-10', days: 57 };
    expect(bucketsOf(range, 'month')).toEqual(['2026-10-01', '2026-11-01', '2026-12-01']);
    expect(bucketsOf({ from: '2026-12-01', to: '2026-12-03', days: 3 }, 'day')).toHaveLength(3);
  });
});

describe('numbers', () => {
  it('median, percent', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
    expect(percent(1, 3)).toBe(33);
    expect(percent(1, 0)).toBeNull();
  });

  it('CSV fields are quoted and formulas defused', () => {
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvField(-5)).toBe('-5');
    expect(csvField(null)).toBe('');
  });
});
