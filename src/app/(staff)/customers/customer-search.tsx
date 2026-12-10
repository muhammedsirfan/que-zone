'use client';

import { ChevronRight, Users } from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/components/app/empty-state';
import { useState, useTransition } from 'react';
import { ErrorText, FormRow } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { Customer } from '@/server/services/customers';
import { useStrings } from '@/components/app/vocabulary';
import { formatPhone } from '@/shared/domain/phone';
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
      <form onSubmit={submit} className="max-w-2xl">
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
        <div className="overflow-hidden rounded-2xl border bg-card shadow-card">
          <ul className="-mb-px grid md:grid-cols-2 2xl:grid-cols-3">
            {customers.map((customer) => (
              <li key={customer.id} className="border-b md:border-r">
                <Link
                  href={`/customers/${customer.id}`}
                  className="flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/60"
                >
                  <span
                    aria-hidden
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
                  >
                    {customer.fullName.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{customer.fullName}</span>
                    <span className="block text-sm text-muted-foreground tabular-nums">
                      {customer.phone ? formatPhone(customer.phone) : null}
                    </span>
                  </span>
                  <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
