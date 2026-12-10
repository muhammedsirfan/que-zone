import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageTitle, Panel } from '@/components/app/panel';
import { TicketList } from '@/components/app/ticket-list';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { getCustomer } from '@/server/services/customers';
import { listTickets } from '@/server/services/tickets';
import { getBusiness } from '@/server/services/tenancy';
import { phoneCountries } from '@/shared/domain/phone';
import { listStages } from '@/server/services/workflow';
import { can, scopeOf } from '@/shared/permissions/can';
import { getStrings } from '@/server/auth/words';
import { CustomerForm } from './customer-form';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.customers.title };
}

export default async function CustomerPage({ params }: PageProps<'/customers/[id]'>) {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  if (scopeOf(actor, 'customer.read') !== 'all') notFound();
  const { id } = await params;
  const customer = await orNotFound(getCustomer(actor, id));
  const tickets = await listTickets(actor, { customerId: customer.id });
  return (
    <>
      <PageTitle>{customer.fullName}</PageTitle>
      <Panel title={STRINGS.customers.edit}>
        <CustomerForm
          customer={customer}
          editable={can(actor, 'customer.update')}
          phone={{ countries: phoneCountries(), defaultCountry: (await getBusiness(actor)).defaultCountry }}
        />
      </Panel>
      <h2 className="mt-8 mb-3 text-lg font-semibold">{STRINGS.customers.tickets}</h2>
      <TicketList tickets={tickets} stages={await listStages(actor)} empty={STRINGS.customers.noTickets} />
    </>
  );
}
