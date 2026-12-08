import type { Metadata } from 'next';
import { PageTitle } from '@/components/app/panel';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { searchCustomers } from '@/server/services/customers';
import { STRINGS } from '@/shared/strings/en';
import { CustomerSearch } from './customer-search';

export const metadata: Metadata = { title: STRINGS.customers.title };

export default async function CustomersPage() {
  const { actor } = await requireSession();
  const customers = await orNotFound(searchCustomers(actor));
  return (
    <>
      <PageTitle>{STRINGS.customers.title}</PageTitle>
      <CustomerSearch initial={customers} />
    </>
  );
}
