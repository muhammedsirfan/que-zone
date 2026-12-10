import { AlertTriangle, ArrowDown, ArrowUp, Flame, Package, PauseCircle, Ticket } from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/components/app/empty-state';
import type { TicketSummary } from '@/server/services/tickets';
import type { Stage } from '@/server/services/workflow';
import { formatDate, isOverdue } from '@/shared/domain/dates';
import { getBusinessToday, getStrings } from '@/server/auth/words';
import { fmt } from '@/shared/strings/en';
import { stageTone } from './stage-tone';
import { StageBar } from './stage-track';
import { StatusChip } from './status-chip';
import { ticketFlags, type FlagKey, type FlagTone } from './ticket-flags';
import { TicketTag } from './ticket-tag';

const FLAG_ICONS = {
  overdue: AlertTriangle,
  parts: Package,
  hold: PauseCircle,
  urgent: Flame,
  high: ArrowUp,
  low: ArrowDown,
} as const;

const FLAG_TEXT: Record<FlagTone, string> = {
  success: 'text-success',
  warning: 'text-warning',
  danger: 'text-destructive',
  info: 'text-info',
  neutral: 'text-muted-foreground',
};

// One link per ticket: stacked lines when narrow, table columns when there is room.
const COLUMNS = '@2xl:grid-cols-[8.75rem_minmax(0,1fr)_8rem_8rem_6rem] @2xl:items-center @2xl:gap-3';

export async function TicketList({
  tickets,
  stages,
  empty,
  emptyAction,
  notes,
}: {
  tickets: TicketSummary[];
  stages: Stage[];
  empty: string;
  /** What to do when the list is empty, e.g. take in the first one. */
  emptyAction?: { href: string; label: string };
  /** A short extra line per ticket id, e.g. "3 days waiting". */
  notes?: Map<string, string>;
}) {
  const STRINGS = await getStrings();
  const today = await getBusinessToday();
  if (tickets.length === 0) {
    return <EmptyState icon={Ticket} message={empty} action={emptyAction} />;
  }
  const text = STRINGS.tickets;
  const flagLabel = (key: FlagKey) =>
    ({
      overdue: text.overdue,
      parts: text.awaitingParts,
      hold: STRINGS.search.onHold,
      urgent: STRINGS.priority.urgent,
      high: STRINGS.priority.high,
      low: STRINGS.priority.low,
    })[key];
  return (
    <div className="@container overflow-hidden rounded-2xl border bg-card shadow-card">
      <div
        aria-hidden
        className={`hidden border-b bg-muted/60 px-4 py-2.5 text-xs font-medium text-muted-foreground @2xl:grid ${COLUMNS}`}
      >
        <span>{text.ticket}</span>
        <span>{text.itemAndCustomer}</span>
        <span>{text.stepNow}</span>
        <span>{text.technician}</span>
        <span>{text.expectedShort}</span>
      </div>
      <ul className="divide-y">
        {tickets.map((ticket) => {
          const steps = stages.filter((s) => s.serviceTypeId === ticket.serviceTypeId && !s.closesOnEnter);
          const onTrack = steps.some((s) => s.key === ticket.stageKey);
          const late = isOverdue(ticket.expectedDate, !!ticket.closedAt, today);
          const flags = ticketFlags({ ...ticket, overdue: late });
          return (
            <li key={ticket.id}>
              <Link
                href={`/tickets/${ticket.id}`}
                className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-4 py-3 transition-colors hover:bg-muted/70 focus-visible:bg-muted ${COLUMNS}`}
              >
                <span className="flex flex-wrap items-center gap-2 @2xl:gap-1.5">
                  <TicketTag number={ticket.ticketNumber} />
                  {flags.main ? (
                    <StatusChip tone={flags.main.tone} icon={FLAG_ICONS[flags.main.key]}>
                      {flagLabel(flags.main.key)}
                    </StatusChip>
                  ) : null}
                  {flags.rest.length > 0 ? (
                    <span className="flex items-center gap-1">
                      {flags.rest.map((flag) => {
                        const Icon = FLAG_ICONS[flag.key];
                        return (
                          <span key={flag.key} title={flagLabel(flag.key)} className={FLAG_TEXT[flag.tone]}>
                            <Icon aria-hidden className="size-4" />
                            <span className="sr-only">{flagLabel(flag.key)}</span>
                          </span>
                        );
                      })}
                    </span>
                  ) : null}
                </span>
                <span className="col-span-2 min-w-0 @2xl:col-span-1">
                  <span className="line-clamp-2 font-medium break-words">
                    {[ticket.itemBrand, ticket.itemModel, ticket.itemType].filter(Boolean).join(' ')}
                    {ticket.itemCount > 1 ? (
                      <span className="ml-1.5 text-sm font-normal text-muted-foreground">
                        {fmt(STRINGS.items.more, { n: ticket.itemCount - 1 })}
                      </span>
                    ) : null}
                  </span>
                  <span className="block truncate text-sm text-muted-foreground">{ticket.customerName}</span>
                  {notes?.get(ticket.id) ? (
                    <span className="block text-xs font-medium text-warning">{notes.get(ticket.id)}</span>
                  ) : null}
                </span>
                <span className="col-start-2 row-start-1 flex w-24 flex-col gap-1 self-center @2xl:col-start-auto @2xl:row-start-auto @2xl:w-auto">
                  <span
                    className={`w-fit rounded-full px-2.5 py-0.5 text-xs font-medium ${stageTone(ticket.stageKey).pill}`}
                  >
                    {ticket.stageName}
                  </span>
                  {onTrack ? (
                    <StageBar steps={steps} currentKey={ticket.stageKey} closed={!!ticket.closedAt} />
                  ) : null}
                </span>
                <span className="truncate text-sm text-muted-foreground">
                  {ticket.technicianName ?? text.unassigned}
                </span>
                <span
                  className={`text-right text-sm tabular-nums @2xl:text-left ${late ? 'font-medium text-destructive' : 'text-muted-foreground'}`}
                >
                  {ticket.expectedDate ? (
                    <>
                      {/* The table has an "Expected" heading; the stacked phone layout needs the word. */}
                      <span className="@2xl:hidden">
                        {fmt(text.due, { date: formatDate(ticket.expectedDate) })}
                      </span>
                      <span className="hidden @2xl:inline">{formatDate(ticket.expectedDate)}</span>
                    </>
                  ) : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
