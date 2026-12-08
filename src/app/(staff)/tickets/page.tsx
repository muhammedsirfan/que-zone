import type { Metadata } from 'next';
import { PageTitle } from '@/components/app/panel';
import { TicketList } from '@/components/app/ticket-list';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { listTickets } from '@/server/services/tickets';
import { listStages } from '@/server/services/workflow';
import { STRINGS } from '@/shared/strings/en';

export const metadata: Metadata = { title: STRINGS.tickets.title };

export default async function TicketsPage() {
  const { actor } = await requireSession();
  const tickets = await orNotFound(listTickets(actor));
  return (
    <>
      <PageTitle>{STRINGS.tickets.title}</PageTitle>
      <TicketList tickets={tickets} stages={await listStages(actor)} empty={STRINGS.tickets.empty} />
    </>
  );
}
