import { cn } from 'cn';

/**
 * A ticket number drawn like the tag tied to the item: a punched hole and fixed-width figures. This is
 * the one signature detail of the app; use it wherever a ticket is named.
 */
export function TicketTag({ number, large }: { number: string; large?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 rounded-md border border-input bg-card py-0.5 pr-2.5 pl-2 font-mono font-medium whitespace-nowrap tabular-nums',
        large ? 'gap-3 py-1 pr-4 pl-3 text-xl' : 'text-sm',
      )}
    >
      <span
        aria-hidden
        className={cn('rounded-full border border-input bg-background', large ? 'size-2.5' : 'size-2')}
      />
      {number}
    </span>
  );
}
