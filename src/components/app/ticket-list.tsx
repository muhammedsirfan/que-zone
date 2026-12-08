import { PauseCircle } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import type { TicketSummary } from '@/server/services/tickets';
import type { Stage } from '@/server/services/workflow';
import { formatDate } from '@/shared/domain/dates';
import { STRINGS } from '@/shared/strings/en';
import { StageBar } from './stage-track';

/** Cards rather than a table, so that it reads well on a phone. */
export function TicketList({
  tickets,
  stages,
  empty,
}: {
  tickets: TicketSummary[];
  stages: Stage[];
  empty: string;
}) {
  if (tickets.length === 0) {
    return <p className="rounded-2xl border border-dashed p-6 text-center text-muted-foreground">{empty}</p>;
  }
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {tickets.map((ticket) => {
        const steps = stages.filter((s) => s.serviceTypeId === ticket.serviceTypeId && !s.closesOnEnter);
        const onTrack = steps.some((s) => s.key === ticket.stageKey);
        return (
          <li key={ticket.id}>
            <Link
              href={`/tickets/${ticket.id}`}
              className="flex h-full flex-col gap-2 rounded-2xl border bg-card p-4 transition-colors hover:border-primary"
            >
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold tabular-nums">{ticket.ticketNumber}</span>
                <span className="flex gap-2">
                  {ticket.onHold ? (
                    <Badge className="bg-warning-surface text-warning">
                      <PauseCircle aria-hidden />
                      {STRINGS.nextStep.hold}
                    </Badge>
                  ) : null}
                  {ticket.priority === 'normal' ? null : (
                    <Badge variant="outline">{STRINGS.priority[ticket.priority]}</Badge>
                  )}
                </span>
              </span>
              <span className="text-base">
                {[ticket.itemBrand, ticket.itemModel, ticket.itemType].filter(Boolean).join(' ')}
              </span>
              <span className="flex flex-wrap justify-between gap-x-3 text-sm text-muted-foreground">
                <span>{ticket.customerName}</span>
                <span>{ticket.technicianName ?? STRINGS.tickets.unassigned}</span>
                {ticket.expectedDate ? <span>{formatDate(ticket.expectedDate)}</span> : null}
              </span>
              <span className="mt-auto flex flex-col gap-1">
                {onTrack ? (
                  <StageBar steps={steps} currentKey={ticket.stageKey} closed={!!ticket.closedAt} />
                ) : null}
                <span className="text-sm font-medium">{ticket.stageName}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
