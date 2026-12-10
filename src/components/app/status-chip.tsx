import { cn } from 'cn';
import type { FlagTone } from './ticket-flags';

export const TONE_CLASSES: Record<FlagTone, string> = {
  success: 'bg-success-surface text-success',
  warning: 'bg-warning-surface text-warning',
  danger: 'bg-danger-surface text-destructive',
  info: 'bg-info-surface text-info',
  neutral: 'bg-muted text-muted-foreground',
};

/** One small coloured label for a state: the same colours for staff and the platform. */
export function StatusChip({
  tone,
  icon: Icon,
  className,
  children,
}: {
  tone: FlagTone;
  icon?: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        TONE_CLASSES[tone],
        className,
      )}
    >
      {Icon ? <Icon aria-hidden className="size-3.5" /> : null}
      {children}
    </span>
  );
}
