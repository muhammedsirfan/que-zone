import { AlertTriangle, PauseCircle, Ticket, UserRound } from 'lucide-react';
import { cn } from 'cn';
import { StatCard } from '@/components/app/stat-card';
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
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      <li>
        <StatCard href="/tickets?open=1" label={STRINGS.dashboard.open} value={open} icon={Ticket} />
      </li>
      <li>
        <StatCard
          href={list(`technician=${userId}`)}
          label={STRINGS.dashboard.mine}
          value={counts.mine}
          icon={UserRound}
        />
      </li>
      <li>
        <StatCard
          href={list('hold=1')}
          label={STRINGS.dashboard.onHold}
          value={counts.onHold}
          icon={PauseCircle}
          tone={counts.onHold > 0 ? 'warning' : 'neutral'}
        />
      </li>
      <li>
        <StatCard
          href={list('overdue=1')}
          label={STRINGS.dashboard.overdue}
          value={counts.overdue}
          icon={AlertTriangle}
          tone={counts.overdue > 0 ? 'danger' : 'neutral'}
        />
      </li>
    </ul>
  );
}

/** The open work, step by step in the order it flows, as bars sized against the busiest step. */
export async function ByStep({ stages }: { stages: DashboardCounts['stages'] }) {
  const STRINGS = await getStrings();
  const most = Math.max(1, ...stages.map((stage) => stage.count));
  return (
    <section className="rounded-2xl border bg-card p-5 shadow-card">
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
