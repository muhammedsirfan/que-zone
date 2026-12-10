import type { Metadata } from 'next';
import { PageHeader } from '@/components/app/page-header';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { searchCustomers } from '@/server/services/customers';
import { getStrings } from '@/server/auth/words';
import { CustomerSearch } from './customer-search';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.customers.title };
}

export default async function CustomersPage() {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  const customers = await orNotFound(searchCustomers(actor));
  return (
    <>
      <PageHeader title={STRINGS.customers.title} description={STRINGS.customers.hint} />
      <CustomerSearch initial={customers} />
    </>
  );
}
