import { Inbox, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';

/** What a list shows when it has nothing in it (Q129): a quiet icon, one line, and the next thing to do. */
export function EmptyState({
  message,
  icon: Icon = Inbox,
  action,
}: {
  message: string;
  icon?: LucideIcon;
  action?: { href: string; label: string };
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-10 text-center">
      <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon aria-hidden className="size-5" />
      </span>
      <p className="text-sm text-muted-foreground">{message}</p>
      {action ? (
        <Link href={action.href} className={buttonVariants({ variant: 'outline', className: 'h-11 px-4' })}>
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}
