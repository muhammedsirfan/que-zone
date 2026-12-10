import { PauseCircle, Ticket } from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/components/app/empty-state';
import { Badge } from '@/components/ui/badge';
import type { TicketSummary } from '@/server/services/tickets';
import type { Stage } from '@/server/services/workflow';
import { formatDate } from '@/shared/domain/dates';
import { getStrings } from '@/server/auth/words';
import { fmt } from '@/shared/strings/en';
import { stageTone } from './stage-tone';
import { StageBar } from './stage-track';
import { TicketTag } from './ticket-tag';

// One link per ticket: stacked lines when narrow, table columns when there is room.
const COLUMNS = '@2xl:grid-cols-[8.75rem_minmax(0,1fr)_8rem_8rem_6rem] @2xl:items-center @2xl:gap-3';

export async function TicketList({
  tickets,
  stages,
  empty,
  emptyAction,
}: {
  tickets: TicketSummary[];
  stages: Stage[];
  empty: string;
  /** What to do when the list is empty, e.g. take in the first one. */
  emptyAction?: { href: string; label: string };
}) {
  const STRINGS = await getStrings();
  if (tickets.length === 0) {
    return <EmptyState icon={Ticket} message={empty} action={emptyAction} />;
  }
  const text = STRINGS.tickets;
  return (
    <div className="@container overflow-hidden rounded-lg border bg-card">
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
          return (
            <li key={ticket.id}>
              <Link
                href={`/tickets/${ticket.id}`}
                className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-4 py-3.5 transition-colors hover:bg-muted/70 focus-visible:bg-muted ${COLUMNS}`}
              >
                <span className="flex flex-wrap items-center gap-2 @2xl:flex-col @2xl:items-start @2xl:gap-1">
                  <TicketTag number={ticket.ticketNumber} />
                  {ticket.onHold ? (
                    <Badge variant="outline" className="text-warning">
                      <PauseCircle aria-hidden />
                      {ticket.holdReason === 'waiting_parts' ? text.awaitingParts : STRINGS.search.onHold}
                    </Badge>
                  ) : null}
                  {ticket.priority === 'normal' ? null : (
                    <Badge
                      variant="outline"
                      className={
                        ticket.priority === 'urgent'
                          ? 'text-destructive'
                          : ticket.priority === 'high'
                            ? 'text-warning'
                            : ''
                      }
                    >
                      {STRINGS.priority[ticket.priority]}
                    </Badge>
                  )}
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
                <span className="text-right text-sm text-muted-foreground tabular-nums @2xl:text-left">
                  {ticket.expectedDate ? formatDate(ticket.expectedDate) : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
