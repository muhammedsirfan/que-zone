import type { Metadata } from 'next';
import { TicketList } from '@/components/app/ticket-list';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { listTickets } from '@/server/services/tickets';
import { STRINGS } from '@/shared/strings/en';

export const metadata: Metadata = { title: STRINGS.tickets.title };

export default async function TicketsPage() {
  const { actor } = await requireSession();
  const tickets = await orNotFound(listTickets(actor));
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{STRINGS.tickets.title}</h1>
      <TicketList tickets={tickets} empty={STRINGS.tickets.empty} />
    </>
  );
}
