import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import type { TicketSummary } from '@/server/services/tickets';
import { formatDate } from '@/shared/domain/dates';
import { STRINGS } from '@/shared/strings/en';

/** Cards rather than a table, so that it reads well on a phone. */
export function TicketList({ tickets, empty }: { tickets: TicketSummary[]; empty: string }) {
  if (tickets.length === 0) return <p className="text-muted-foreground">{empty}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {tickets.map((ticket) => (
        <li key={ticket.id}>
          <Link href={`/tickets/${ticket.id}`} className="block rounded-xl border p-3 hover:bg-muted">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">{ticket.ticketNumber}</span>
              <span className="flex gap-2">
                <Badge variant="secondary">{ticket.stageName}</Badge>
                <Badge variant="outline">{STRINGS.priority[ticket.priority]}</Badge>
              </span>
            </span>
            <span className="mt-1 block text-sm">
              {[ticket.itemType, ticket.itemBrand, ticket.itemModel].filter(Boolean).join(' · ')}
            </span>
            <span className="block text-sm text-muted-foreground">
              {[
                ticket.customerName,
                ticket.technicianName ?? STRINGS.tickets.unassigned,
                ticket.expectedDate ? formatDate(ticket.expectedDate) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
