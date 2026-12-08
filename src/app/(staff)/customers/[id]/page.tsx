import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { TicketList } from '@/components/app/ticket-list';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { getCustomer } from '@/server/services/customers';
import { listTickets } from '@/server/services/tickets';
import { can, scopeOf } from '@/shared/permissions/can';
import { STRINGS } from '@/shared/strings/en';
import { CustomerForm } from './customer-form';

export const metadata: Metadata = { title: STRINGS.customers.title };

export default async function CustomerPage({ params }: PageProps<'/customers/[id]'>) {
  const { actor } = await requireSession();
  if (scopeOf(actor, 'customer.read') !== 'all') notFound();
  const { id } = await params;
  const customer = await orNotFound(getCustomer(actor, id));
  const tickets = await listTickets(actor, { customerId: customer.id });
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{customer.fullName}</h1>
      <CustomerForm customer={customer} editable={can(actor, 'customer.update')} />
      <h2 className="mt-8 mb-3 text-lg font-semibold">{STRINGS.customers.tickets}</h2>
      <TicketList tickets={tickets} empty={STRINGS.customers.noTickets} />
    </>
  );
}
