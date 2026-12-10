'use client';

import { Users } from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/components/app/empty-state';
import { useState, useTransition } from 'react';
import { ErrorText, FormRow } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Customer } from '@/server/services/customers';
import { useStrings } from '@/components/app/vocabulary';
import { searchCustomersAction } from './actions';

export function CustomerSearch({ initial }: { initial: Customer[] }) {
  const STRINGS = useStrings();
  const [customers, setCustomers] = useState(initial);
  const [q, setQ] = useState('');
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const result = await searchCustomersAction(q);
      if (!result.ok) return setError(result.error.message);
      setError(undefined);
      setCustomers(result.data);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} className="max-w-xl">
        <FormRow id="q" label={STRINGS.customers.searchLabel}>
          <div className="flex gap-2">
            <Input
              id="q"
              type="search"
              autoComplete="off"
              className="h-11"
              value={q}
              onChange={(event) => setQ(event.target.value)}
            />
            <Button type="submit" variant="outline" className="h-11" disabled={pending}>
              {pending ? STRINGS.customers.searching : STRINGS.common.search}
            </Button>
          </div>
        </FormRow>
      </form>
      <ErrorText message={error} />
      {customers.length === 0 ? (
        <EmptyState icon={Users} message={STRINGS.customers.empty} />
      ) : (
        <ul className="flex flex-col gap-2">
          {customers.map((customer) => (
            <li key={customer.id}>
              <Link
                href={`/customers/${customer.id}`}
                className="block rounded-xl border bg-card shadow-sm p-4 transition-colors hover:border-primary"
              >
                <span className="block font-semibold">{customer.fullName}</span>
                <span className="block text-sm text-muted-foreground">{customer.phone}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
