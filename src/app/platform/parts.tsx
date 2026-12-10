import Link from 'next/link';
import { cn } from 'cn';
import { StatusChip } from '@/components/app/status-chip';
import type { FlagTone } from '@/components/app/ticket-flags';
import { formatDateTime as formatAt } from '@/shared/domain/dates';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';

/** Platform screens show times in Gulf time, the home of the platform currency (Q108). */
export const PLATFORM_TZ = 'Asia/Dubai';
export const formatDateTime = (date: Date) => formatAt(date, PLATFORM_TZ);
export const formatDay = (date: Date | null) =>
  date ? new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: PLATFORM_TZ }).format(date) : null;

const STATUS_TONE: Record<string, FlagTone> = {
  active: 'success',
  trialing: 'info',
  past_due: 'warning',
  overdue: 'warning',
  open: 'info',
  paid: 'success',
  suspended: 'danger',
};

/** A company's or an invoice's state, in the same colours everywhere on the platform. */
export function StateChip({ status, label }: { status: string; label: string }) {
  return <StatusChip tone={STATUS_TONE[status] ?? 'neutral'}>{label}</StatusChip>;
}

export function companyStatusLabel(status: string): string {
  const all = STRINGS.billing.statuses;
  return all[status as keyof typeof all] ?? status;
}

/** A plain table that scrolls sideways inside its own box on a phone, never the page. */
export function Table({
  label,
  head,
  children,
}: {
  label: string;
  head: string[];
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="sr-only">{label}</caption>
          <thead className="border-b bg-muted/60 text-left text-xs text-muted-foreground">
            <tr>
              {head.map((h) => (
                <th key={h} scope="col" className="px-4 py-2.5 font-medium whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">{children}</tbody>
        </table>
      </div>
    </div>
  );
}

export const cell = 'px-4 py-3 align-middle';

/** Choices that are links: the page reads the choice from the address. */
export function Pills({
  label,
  options,
}: {
  label: string;
  options: { href: string; label: string; current: boolean }[];
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <Link
          key={option.href}
          href={option.href}
          aria-current={option.current ? 'page' : undefined}
          className={cn(
            'inline-flex min-h-11 items-center rounded-full border px-4 text-sm transition-colors',
            option.current ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted',
          )}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}

export const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

/** One line for a row of the platform activity log. */
export function activityLabel(row: { kind: string; action: string; entityType: string | null }): string {
  const a = STRINGS.platform.activityPage.catalogueActions;
  if (row.kind === 'catalogue') return a[row.entityType as keyof typeof a] ?? row.action;
  if (row.kind === 'wallet') {
    const kinds = STRINGS.billing.kinds;
    return kinds[row.action as keyof typeof kinds] ?? row.action;
  }
  const events = STRINGS.platform.company.eventTypes;
  return events[row.action as keyof typeof events] ?? row.action;
}
