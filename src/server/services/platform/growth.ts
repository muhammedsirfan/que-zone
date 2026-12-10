/** Platform history with no database (Q123). Months are YYYY-MM; times are UTC. */

export interface SubscriptionEventRow {
  businessId: string;
  type: string;
  monthlyPriceMinor: number;
  occurredAt: Date;
}

/** The last `count` months up to and including the month of `now`, oldest first. */
export function lastMonths(now: Date, count: number): string[] {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}

const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return Date.UTC(y, m, 1); // exclusive: the first instant of the next month
};

/**
 * MRR at the end of each month, replayed from subscription events: a company pays from `created` or
 * `reactivated` at its latest price, and stops on a trial, suspension or cancellation (Q123).
 */
export function mrrHistory(
  events: SubscriptionEventRow[],
  months: string[],
): { month: string; mrrMinor: number }[] {
  const byBusiness = new Map<string, SubscriptionEventRow[]>();
  for (const e of [...events].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())) {
    byBusiness.set(e.businessId, [...(byBusiness.get(e.businessId) ?? []), e]);
  }
  return months.map((month) => {
    const end = monthEnd(month);
    let total = 0;
    for (const list of byBusiness.values()) {
      let paying = false;
      let price = 0;
      for (const e of list) {
        if (e.occurredAt.getTime() >= end) break;
        if (['created', 'trial_started', 'plan_changed', 'band_changed'].includes(e.type)) {
          price = e.monthlyPriceMinor;
        }
        if (e.type === 'created' || e.type === 'reactivated') paying = true;
        if (['trial_started', 'trial_extended', 'suspended', 'cancelled'].includes(e.type)) paying = false;
      }
      if (paying) total += price;
    }
    return { month, mrrMinor: total };
  });
}

/** New companies per month and the running total, from creation times. */
export function companyGrowth(
  created: Date[],
  months: string[],
): { month: string; added: number; total: number }[] {
  return months.map((month) => {
    const end = monthEnd(month);
    const start = Date.parse(`${month}-01T00:00:00Z`);
    return {
      month,
      added: created.filter((d) => d.getTime() >= start && d.getTime() < end).length,
      total: created.filter((d) => d.getTime() < end).length,
    };
  });
}
