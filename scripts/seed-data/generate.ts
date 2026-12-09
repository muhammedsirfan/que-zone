import type { Job, Stop } from '../seed-company';

export interface Catalog {
  /** Local mobile numbers are built from this prefix plus a 3-digit counter. */
  phonePrefix: string;
  emailDomain: string;
  customers: string[];
  /** [type, brand, model, identifier, price in whole currency units] */
  items: [string, string, string, string, number][];
  problems: Record<string, string[]>;
  notes: string[];
  publicNotes: string[];
  customFields?: (index: number) => Record<string, unknown>;
  /** Accessories handed in with an item, per item type. */
  accessories?: Record<string, string[]>;
  /** Some tickets bring a second item (M15). */
  multiItem?: boolean;
}

/** How many tickets end at each step. Enough closed ones to fill six months of reports. */
const PLAN: [Stop, number][] = [
  ['intake', 3],
  ['inspection', 3],
  ['estimate', 2],
  ['approval', 3],
  ['repair', 4],
  ['testing', 2],
  ['ready', 3],
  ['collected', 14],
  ['declined', 2],
  ['cancelled', 2],
];

export function makeJobs(catalog: Catalog, scale = 1, only?: Stop[]): Job[] {
  const jobs: Job[] = [];
  let n = 0;
  for (const [stop, count] of PLAN.filter(([s]) => !only || only.includes(s))) {
    for (let k = 0; k < Math.max(1, Math.round(count * scale)); k += 1) {
      const i = n;
      n += 1;
      // Every seventh ticket is a returning customer.
      const who = i % 7 === 6 ? (i - 6) % catalog.customers.length : i % catalog.customers.length;
      const customer = catalog.customers[who]!;
      const [type, brand, model, identifier, price] = catalog.items[(i * 5) % catalog.items.length]!;
      const problems = catalog.problems[type] ?? catalog.problems.default!;
      const open = !['collected', 'declined', 'cancelled'].includes(stop);
      jobs.push({
        customer,
        phone: `${catalog.phonePrefix}${String(who + 1).padStart(3, '0')}`,
        email:
          who % 3 === 0
            ? `${customer.split(' ')[0]!.toLowerCase()}.${who}@${catalog.emailDomain}`
            : undefined,
        item: [type, brand, model],
        identifier: `${identifier}${String(1000 + i)}`,
        accessories: i % 3 === 1 ? [] : catalog.accessories?.[type]?.slice(0, 1 + (i % 2)),
        problem: problems[i % problems.length]!,
        extraItems: catalog.multiItem && i % 5 === 2 ? [extraItem(catalog, i)] : undefined,
        // Tickets still at the front desk are often not assigned yet.
        tech:
          stop === 'intake' && i % 2 === 0 ? null : stop === 'cancelled' ? null : (((i % 2) + 1) as 1 | 2),
        stop,
        due: open ? [3, 1, -2, 5, 0, 2, -1][i % 7] : undefined,
        priority: (['normal', 'normal', 'high', 'normal', 'urgent', 'low'] as const)[i % 6],
        hold:
          stop === 'repair' && i % 4 === 0
            ? 'waiting_parts'
            : stop === 'approval' && i % 3 === 0
              ? 'waiting_customer'
              : undefined,
        retest: stop === 'repair' && i % 4 === 1,
        note: i % 4 === 0 ? catalog.notes[i % catalog.notes.length] : undefined,
        publicNote:
          i % 3 === 0 && stop !== 'intake' ? catalog.publicNotes[i % catalog.publicNotes.length] : undefined,
        amount: String(price + (i % 5) * Math.round(price / 10)),
        customFields: catalog.customFields?.(i),
      });
    }
  }
  return jobs;
}

/** A second, different item for the same ticket. */
function extraItem(catalog: Catalog, i: number): NonNullable<Job['extraItems']>[number] {
  const [type, brand, model, identifier] = catalog.items[(i * 5 + 3) % catalog.items.length]!;
  const problems = catalog.problems[type] ?? catalog.problems.default!;
  return {
    item: [type, brand, model],
    identifier: `${identifier}${String(2000 + i)}`,
    accessories: catalog.accessories?.[type]?.slice(0, 1),
    problem: problems[(i + 1) % problems.length]!,
  };
}
