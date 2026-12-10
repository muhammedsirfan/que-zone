import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { getStrings } from '@/server/auth/words';

/** A titled block of the home page, with a link to the full list when there is more. */
export async function Section({
  title,
  href,
  children,
}: {
  title: string;
  href?: string;
  children: React.ReactNode;
}) {
  const STRINGS = await getStrings();
  return (
    <section className="min-w-0">
      <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-base font-medium">{title}</h2>
        {href ? (
          <Link
            href={href}
            aria-label={`${STRINGS.dashboard.seeAll}: ${title}`}
            className="flex min-h-11 items-center gap-1 rounded-md px-2 text-sm text-primary hover:underline"
          >
            {STRINGS.dashboard.seeAll}
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** Four numbers in a row on a computer, two on a phone. */
export function CardRow({ children }: { children: React.ReactNode }) {
  return <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">{children}</ul>;
}

/** Bars sized against the largest value, each a link when it has somewhere to go. */
export function Bars({
  rows,
}: {
  rows: { key: string; label: string; count: number; href?: string; bar?: string }[];
}) {
  const most = Math.max(1, ...rows.map((row) => row.count));
  return (
    <ul className="flex flex-col gap-1">
      {rows.map((row) => {
        const body = (
          <>
            <span className="truncate">{row.label}</span>
            <span aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
              <span
                className={`block h-full rounded-full ${row.bar ?? 'bg-primary'}`}
                style={{ width: `${(row.count / most) * 100}%` }}
              />
            </span>
            <span className={`text-right tabular-nums ${row.count === 0 ? 'text-muted-foreground' : ''}`}>
              {row.count}
            </span>
          </>
        );
        const grid =
          'grid min-h-11 grid-cols-[minmax(0,8rem)_minmax(0,1fr)_2rem] items-center gap-3 rounded-md px-2 text-sm';
        return (
          <li key={row.key}>
            {row.href ? (
              <Link href={row.href} className={`${grid} transition-colors hover:bg-muted`}>
                {body}
              </Link>
            ) : (
              <div className={grid}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
