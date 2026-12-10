'use client';

import { Search } from 'lucide-react';
import { cn } from 'cn';
import { useStrings } from '@/components/app/vocabulary';

/** The command bar is mounted once; every search button asks it to open. */
export const OPEN_COMMAND_EVENT = 'qz:open-command';

export function SearchButton({
  variant,
  label,
  className,
}: {
  variant: 'full' | 'icon';
  /** Words for the full button when it asks for something specific, e.g. a customer. */
  label?: string;
  className?: string;
}) {
  const text = useStrings().command;
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event(OPEN_COMMAND_EVENT))}
      title={variant === 'icon' ? text.open : undefined}
      className={cn(
        'flex min-h-11 items-center gap-2 rounded-lg text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
        variant === 'full' ? 'w-full border bg-background px-3' : 'size-11 justify-center',
        className,
      )}
    >
      <Search aria-hidden className="size-4 shrink-0" />
      <span className={variant === 'full' ? 'flex-1 text-left' : 'sr-only'}>{label ?? text.open}</span>
      {variant === 'full' ? (
        <kbd aria-hidden className="hidden rounded border px-1.5 text-xs sm:inline">
          {text.shortcut}
        </kbd>
      ) : null}
    </button>
  );
}
