import { cn } from 'cn';
import Link from 'next/link';
import type { DashboardCounts } from '@/server/services/search';
import { stageTone } from '@/components/app/stage-tone';
import { getStrings } from '@/server/auth/words';

/** Every number opens the list of exactly the tickets it counted, which is why each link says "open". */
const list = (query: string) => `/tickets?${query}&open=1`;

/** Only a number that needs action takes a colour. */
export async function Totals({ counts, userId }: { counts: DashboardCounts; userId: string }) {
  const STRINGS = await getStrings();
  const open = counts.stages.reduce((sum, stage) => sum + stage.count, 0);
  const totals = [
    { href: '/tickets?open=1', label: STRINGS.dashboard.open, count: open, tone: '' },
    { href: list(`technician=${userId}`), label: STRINGS.dashboard.mine, count: counts.mine, tone: '' },
    {
      href: list('hold=1'),
      label: STRINGS.dashboard.onHold,
      count: counts.onHold,
      tone: counts.onHold > 0 ? 'text-warning' : '',
    },
    {
      href: list('overdue=1'),
      label: STRINGS.dashboard.overdue,
      count: counts.overdue,
      tone: counts.overdue > 0 ? 'text-destructive' : '',
    },
  ];
  return (
    <ul className="grid grid-cols-2 divide-x divide-y overflow-hidden rounded-lg border bg-card lg:grid-cols-4 lg:divide-y-0">
      {totals.map((total) => (
        <li key={total.href}>
          <Link
            href={total.href}
            className="flex h-full min-h-24 flex-col justify-between gap-2 p-5 transition-colors hover:bg-muted/60"
          >
            <span className="text-sm text-muted-foreground">{total.label}</span>
            <span className={cn('text-3xl font-medium tabular-nums', total.tone)}>{total.count}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The open work, step by step in the order it flows, as bars sized against the busiest step. */
export async function ByStep({ stages }: { stages: DashboardCounts['stages'] }) {
  const STRINGS = await getStrings();
  const most = Math.max(1, ...stages.map((stage) => stage.count));
  return (
    <section className="rounded-lg border bg-card p-5">
      <h2 className="mb-3 text-base font-medium">{STRINGS.dashboard.openByStep}</h2>
      <ul className="flex flex-col gap-1">
        {stages.map((stage) => (
          <li key={stage.key}>
            <Link
              href={list(`stage=${stage.key}`)}
              className="grid min-h-11 grid-cols-[minmax(0,7rem)_minmax(0,1fr)_2rem] items-center gap-3 rounded-md px-2 text-sm transition-colors hover:bg-muted"
            >
              <span className="truncate">{stage.name}</span>
              <span aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
                <span
                  className={cn('block h-full rounded-full', stageTone(stage.key).bar)}
                  style={{ width: `${(stage.count / most) * 100}%` }}
                />
              </span>
              <span className={cn('text-right tabular-nums', stage.count === 0 && 'text-muted-foreground')}>
                {stage.count}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
