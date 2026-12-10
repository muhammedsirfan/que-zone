import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { cn } from 'cn';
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
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  href?: string;
  tone?: FlagTone;
  icon?: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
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
      <span className={cn('text-3xl font-semibold tracking-tight tabular-nums', VALUE_TONE[tone])}>
        {value}
      </span>
      {note ? (
        <span className="flex items-center gap-1 text-xs text-muted-foreground">
          {note}
          {href ? <ChevronRight aria-hidden className="size-3" /> : null}
        </span>
      ) : null}
    </>
  );
  const box = 'flex h-full min-h-28 flex-col justify-between gap-2 rounded-xl border bg-card p-5 shadow-xs';
  return href ? (
    <Link href={href} className={cn(box, 'transition-colors hover:border-primary/40 hover:bg-muted/40')}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}
