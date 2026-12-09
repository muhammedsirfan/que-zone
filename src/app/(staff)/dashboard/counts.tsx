import { cn } from 'cn';
import Link from 'next/link';
import type { DashboardCounts } from '@/server/services/search';
import { getStrings } from '@/server/auth/words';

/** Every number opens the list of exactly the tickets it counted, which is why each link says "open". */
const list = (query: string) => `/tickets?${query}&open=1`;

export async function Totals({ counts, userId }: { counts: DashboardCounts; userId: string }) {
  const STRINGS = await getStrings();
  const totals = [
    { query: `technician=${userId}`, label: STRINGS.dashboard.mine, count: counts.mine },
    { query: 'hold=1', label: STRINGS.dashboard.onHold, count: counts.onHold },
    { query: 'overdue=1', label: STRINGS.dashboard.overdue, count: counts.overdue, alert: true },
  ];
  return (
    <ul className="grid grid-cols-3 divide-x overflow-hidden rounded-xl border bg-card">
      {totals.map((total) => (
        <li key={total.query}>
          <Link
            href={list(total.query)}
            className="flex h-full flex-col justify-between gap-1 p-3 hover:bg-muted sm:p-4"
          >
            <span className="text-sm text-muted-foreground">{total.label}</span>{' '}
            <span
              className={cn(
                'text-3xl font-semibold tabular-nums',
                total.count === 0 && 'text-muted-foreground',
                total.alert && total.count > 0 && 'text-destructive',
              )}
            >
              {total.count}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The open work, step by step, in the order it flows: a column on phones, a strip on computers. */
export async function ByStep({ stages }: { stages: DashboardCounts['stages'] }) {
  const STRINGS = await getStrings();
  return (
    <section>
      <h2 className="mb-3 font-semibold">{STRINGS.dashboard.openByStep}</h2>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card lg:flex lg:divide-x lg:divide-y-0">
        {stages.map((stage) => (
          <li key={stage.key} className="lg:flex-1">
            <Link
              href={list(`stage=${stage.key}`)}
              className="flex min-h-11 items-center justify-between gap-3 px-4 text-sm hover:bg-muted lg:h-full lg:flex-col lg:items-start lg:gap-1 lg:px-3 lg:py-3"
            >
              <span>{stage.name}</span>{' '}
              <span
                className={cn(
                  'tabular-nums lg:text-xl',
                  stage.count > 0 ? 'font-semibold' : 'text-muted-foreground',
                )}
              >
                {stage.count}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
