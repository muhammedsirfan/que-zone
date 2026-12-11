import { ArrowDownRight, ArrowRight, ArrowUpRight, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { cn } from 'cn';
import type { Trend } from '@/shared/domain/dashboard';
import type { FlagTone } from './ticket-flags';

const VALUE_TONE: Record<FlagTone, string> = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive',
  info: 'text-info',
  neutral: '',
};

const ICON_TONE: Record<FlagTone, string> = {
  success: 'bg-success-surface text-success',
  warning: 'bg-warning-surface text-warning',
  danger: 'bg-danger-surface text-destructive',
  info: 'bg-info-surface text-info',
  neutral: 'bg-primary/10 text-primary',
};

/**
 * One number with what it counts. Only a number that needs action takes a colour. With `href` the whole
 * card opens the list it counted.
 */
export function StatCard({
  label,
  value,
  note,
  href,
  tone = 'neutral',
  icon: Icon,
  trend,
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  href?: string;
  tone?: FlagTone;
  icon?: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  /** Against the period before, with the words to say it ("+3 vs last week"). */
  trend?: Trend & { text: string; goodWhen: 'up' | 'down' };
}) {
  const body = (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-muted-foreground">{label}</span>
        {Icon ? (
          <span className={cn('flex size-8 items-center justify-center rounded-lg', ICON_TONE[tone])}>
            <Icon aria-hidden className="size-4" />
          </span>
        ) : null}
      </span>
      <span
        className={cn(
          'min-w-0 font-semibold tracking-tight break-words tabular-nums',
          valueSize(value),
          VALUE_TONE[tone],
        )}
      >
        {value}
      </span>
      {trend ? <TrendLine trend={trend} /> : null}
      {note ? (
        <span className="mt-auto flex items-center gap-1 text-xs text-muted-foreground">
          {note}
          {href ? <ChevronRight aria-hidden className="size-3" /> : null}
        </span>
      ) : null}
    </>
  );
  const box =
    'flex h-full min-h-28 flex-col gap-2 rounded-2xl border bg-card p-5 shadow-card motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300';
  return href ? (
    <Link
      href={href}
      className={cn(
        box,
        'transition-[color,background-color,border-color,box-shadow,translate] hover:border-primary/40 hover:bg-muted/40 hover:shadow-sm motion-safe:hover:-translate-y-0.5',
      )}
    >
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

/** A long figure ("AED 161,955.00") steps down a size, so it fits a narrow card instead of being cut off. */
function valueSize(value: React.ReactNode): string {
  const length = typeof value === 'string' || typeof value === 'number' ? String(value).length : 0;
  if (length > 12) return 'text-xl leading-tight';
  if (length > 8) return 'text-2xl leading-tight';
  return 'text-3xl';
}

const TREND_ICON = { up: ArrowUpRight, down: ArrowDownRight, flat: ArrowRight } as const;

/** Green when the change is the good kind, red when not, grey when nothing changed. */
function TrendLine({ trend }: { trend: Trend & { text: string; goodWhen: 'up' | 'down' } }) {
  const Icon = TREND_ICON[trend.direction];
  const tone =
    trend.direction === 'flat'
      ? 'bg-muted text-muted-foreground'
      : trend.direction === trend.goodWhen
        ? 'bg-success-surface text-success'
        : 'bg-danger-surface text-destructive';
  return (
    <span className="flex items-center gap-2 text-xs text-muted-foreground">
      <span className={cn('inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-medium', tone)}>
        <Icon aria-hidden className="size-3" />
        {trend.change > 0 ? `+${trend.change}` : trend.change}
      </span>
      {trend.text}
    </span>
  );
}
