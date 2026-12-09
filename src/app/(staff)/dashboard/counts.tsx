import { cn } from 'cn';
import Link from 'next/link';
import type { DashboardCounts } from '@/server/services/search';
import { STRINGS } from '@/shared/strings/en';

/** Every card opens the list of exactly the tickets it counted, which is why each link says "open". */
function Card({
  href,
  label,
  count,
  alert,
}: {
  href: string;
  label: string;
  count: number;
  alert?: boolean;
}) {
  return (
    <li>
      <Link
        href={`/tickets?${href}&open=1`}
        className="flex h-full flex-col justify-between gap-1 rounded-2xl border bg-card p-3 hover:border-primary"
      >
        <span className="text-sm text-muted-foreground">{label}</span>{' '}
        <span
          className={cn(
            'text-3xl font-semibold tabular-nums',
            count === 0 && 'text-muted-foreground',
            alert && count > 0 && 'text-destructive',
          )}
        >
          {count}
        </span>
      </Link>
    </li>
  );
}

export function Counts({ counts, userId }: { counts: DashboardCounts; userId: string }) {
  return (
    <>
      <ul className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
        <Card href={`technician=${userId}`} label={STRINGS.dashboard.mine} count={counts.mine} />
        <Card href="hold=1" label={STRINGS.dashboard.onHold} count={counts.onHold} />
        <Card href="overdue=1" label={STRINGS.dashboard.overdue} count={counts.overdue} alert />
      </ul>
      <h2 className="mt-8 mb-3 text-lg font-semibold">{STRINGS.dashboard.openByStep}</h2>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {counts.stages.map((stage) => (
          <Card key={stage.key} href={`stage=${stage.key}`} label={stage.name} count={stage.count} />
        ))}
      </ul>
    </>
  );
}
