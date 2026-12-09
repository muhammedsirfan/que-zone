import { describe, expect, it } from 'vitest';
import { computeEstimate, parseQuantity } from './estimate';

describe('parseQuantity', () => {
  it('reads positive numbers with up to two places', () => {
    expect(parseQuantity('1')).toBe(100);
    expect(parseQuantity('1.5')).toBe(150);
    expect(parseQuantity(' 0.25 ')).toBe(25);
  });
  it('refuses zero, negatives, three places and text', () => {
    for (const bad of ['0', '0.00', '-1', '1.234', 'x', '', '1,5']) expect(parseQuantity(bad)).toBeNull();
  });
});

describe('computeEstimate', () => {
  it('adds lines and 5% tax', () => {
    const t = computeEstimate(
      [
        { quantity: '1', unitPrice: '100.00' },
        { quantity: '2', unitPrice: '12.50' },
      ],
      500,
      'AED',
    );
    expect(t.lineTotals).toEqual([10000, 2500]);
    expect(t.subtotalMinor).toBe(12500);
    expect(t.taxMinor).toBe(625);
    expect(t.totalMinor).toBe(13125);
  });
  it('rounds half up, per line and on the tax', () => {
    // 0.5 x 0.01 = 0.005, rounds to 0.01
    expect(computeEstimate([{ quantity: '0.5', unitPrice: '0.01' }], 0, 'AED').lineTotals).toEqual([1]);
    // 5% of 0.10 = 0.005, rounds to 0.01
    expect(computeEstimate([{ quantity: '1', unitPrice: '0.10' }], 500, 'AED').taxMinor).toBe(1);
  });
  it('uses three decimals for KWD and none for JPY', () => {
    expect(computeEstimate([{ quantity: '1', unitPrice: '1.234' }], 0, 'KWD').subtotalMinor).toBe(1234);
    expect(computeEstimate([{ quantity: '3', unitPrice: '500' }], 1000, 'JPY').totalMinor).toBe(1650);
  });
  it('is zero without lines or tax', () => {
    expect(computeEstimate([], 500, 'AED')).toEqual({
      lineTotals: [],
      subtotalMinor: 0,
      taxMinor: 0,
      totalMinor: 0,
    });
  });
});
