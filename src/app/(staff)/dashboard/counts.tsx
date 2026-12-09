import { cn } from 'cn';
import { AlertTriangle, Inbox, PauseCircle, UserCheck, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { DashboardCounts } from '@/server/services/search';
import { stageTone } from '@/components/app/stage-tone';
import { getStrings } from '@/server/auth/words';

/** Every number opens the list of exactly the tickets it counted, which is why each link says "open". */
const list = (query: string) => `/tickets?${query}&open=1`;

type Tone = 'brand' | 'warning' | 'danger' | 'neutral';
const TONES: Record<Tone, string> = {
  brand: 'bg-gradient-to-br from-primary to-primary/70 text-primary-foreground shadow-sm',
  warning: 'bg-gradient-to-br from-amber-500 to-orange-500 text-white shadow-sm',
  danger: 'bg-gradient-to-br from-red-500 to-rose-600 text-white shadow-sm',
  neutral: 'bg-gradient-to-br from-slate-500 to-slate-700 text-white shadow-sm',
};

export async function Totals({ counts, userId }: { counts: DashboardCounts; userId: string }) {
  const STRINGS = await getStrings();
  const open = counts.stages.reduce((sum, stage) => sum + stage.count, 0);
  const totals: { href: string; label: string; count: number; icon: LucideIcon; tone: Tone }[] = [
    { href: '/tickets?open=1', label: STRINGS.dashboard.open, count: open, icon: Inbox, tone: 'brand' },
    {
      href: list(`technician=${userId}`),
      label: STRINGS.dashboard.mine,
      count: counts.mine,
      icon: UserCheck,
      tone: 'neutral',
    },
    {
      href: list('hold=1'),
      label: STRINGS.dashboard.onHold,
      count: counts.onHold,
      icon: PauseCircle,
      tone: counts.onHold > 0 ? 'warning' : 'neutral',
    },
    {
      href: list('overdue=1'),
      label: STRINGS.dashboard.overdue,
      count: counts.overdue,
      icon: AlertTriangle,
      tone: counts.overdue > 0 ? 'danger' : 'neutral',
    },
  ];
  return (
    <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {totals.map((total) => (
        <li key={total.href}>
          <Link
            href={total.href}
            className="flex h-full min-h-28 flex-col justify-between gap-3 rounded-xl border bg-card p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-muted-foreground">{total.label}</span>
              <span className={cn('flex size-9 items-center justify-center rounded-lg', TONES[total.tone])}>
                <total.icon aria-hidden className="size-5" />
              </span>
            </span>
            <span className="text-3xl font-semibold tabular-nums">{total.count}</span>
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
    <section className="rounded-xl border bg-card p-4 shadow-sm sm:p-6">
      <h2 className="mb-4 text-base font-semibold tracking-tight">{STRINGS.dashboard.openByStep}</h2>
      <ul className="flex flex-col gap-1">
        {stages.map((stage) => (
          <li key={stage.key}>
            <Link
              href={list(`stage=${stage.key}`)}
              className="grid min-h-11 grid-cols-[minmax(0,8rem)_minmax(0,1fr)_2rem] items-center gap-3 rounded-lg px-2 text-sm hover:bg-muted sm:grid-cols-[10rem_minmax(0,1fr)_2rem]"
            >
              <span className="truncate">{stage.name}</span>
              <span aria-hidden className="h-2.5 overflow-hidden rounded-full bg-muted">
                <span
                  className={cn('block h-full rounded-full', stageTone(stage.key).bar)}
                  style={{ width: `${(stage.count / most) * 100}%` }}
                />
              </span>
              <span
                className={cn(
                  'text-right tabular-nums',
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
