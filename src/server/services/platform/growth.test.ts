import { describe, expect, it } from 'vitest';
import { companyGrowth, lastMonths, mrrHistory } from './growth';

const at = (iso: string) => new Date(`${iso}T12:00:00Z`);

describe('MRR history (Q123)', () => {
  it('replays created, band changes, suspension and reactivation; trials do not count', () => {
    const months = lastMonths(at('2026-12-10'), 4);
    expect(months).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    const history = mrrHistory(
      [
        { businessId: 'a', type: 'created', monthlyPriceMinor: 100, occurredAt: at('2026-09-05') },
        { businessId: 'a', type: 'band_changed', monthlyPriceMinor: 150, occurredAt: at('2026-10-02') },
        { businessId: 'a', type: 'suspended', monthlyPriceMinor: 0, occurredAt: at('2026-11-03') },
        { businessId: 'a', type: 'reactivated', monthlyPriceMinor: 0, occurredAt: at('2026-12-01') },
        { businessId: 'b', type: 'trial_started', monthlyPriceMinor: 500, occurredAt: at('2026-10-01') },
      ],
      months,
    );
    expect(history.map((h) => h.mrrMinor)).toEqual([100, 150, 0, 150]);
  });

  it('counts companies per month and the running total', () => {
    const growth = companyGrowth(
      [at('2026-09-01'), at('2026-11-20'), at('2026-11-21')],
      ['2026-10', '2026-11'],
    );
    expect(growth).toEqual([
      { month: '2026-10', added: 0, total: 1 },
      { month: '2026-11', added: 2, total: 3 },
    ]);
  });
});
