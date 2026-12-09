import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/app/panel';
import { TicketList } from '@/components/app/ticket-list';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { searchTickets } from '@/server/services/search';
import { listTechnicians } from '@/server/services/users';
import { listStages } from '@/server/services/workflow';
import { scopeOf } from '@/shared/permissions/can';
import { TicketFilterSchema, type TicketFilter } from '@/shared/schemas/search';
import { getStrings } from '@/server/auth/words';
import { SearchForm } from './search-form';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.tickets.title };
}

const address = (filter: TicketFilter) => {
  const query = new URLSearchParams(
    Object.entries(filter).map(([key, value]) => [key, value === true ? '1' : String(value)]),
  ).toString();
  return query ? `/tickets?${query}` : '/tickets';
};

const pageLink = 'min-h-11 content-center rounded-xl border bg-card shadow-sm px-4 text-primary';

export default async function TicketsPage({ searchParams }: PageProps<'/tickets'>) {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  // A hand-typed address with nonsense in it shows the unfiltered list.
  const filter = TicketFilterSchema.safeParse(await searchParams).data ?? {};
  const { tickets, nextBefore } = await orNotFound(searchTickets(actor, filter));
  const stages = await listStages(actor);
  const steps = [...new Map(stages.map((s) => [s.key, s])).values()];
  const { before, ...criteria } = filter;
  const filtered = Object.keys(criteria).length > 0;

  return (
    <>
      <PageTitle>{STRINGS.tickets.title}</PageTitle>
      <SearchForm
        filter={filter}
        stages={steps}
        technicians={scopeOf(actor, 'ticket.read') === 'all' ? await listTechnicians(actor) : null}
      />
      <TicketList
        tickets={tickets}
        stages={stages}
        empty={filtered ? STRINGS.search.noMatch : STRINGS.tickets.empty}
      />
      <div className="mt-4 flex justify-between gap-3">
        {before ? (
          <Link href={address(criteria)} className={pageLink}>
            {STRINGS.search.newest}
          </Link>
        ) : (
          <span />
        )}
        {nextBefore ? (
          <Link href={address({ ...criteria, before: nextBefore })} className={pageLink}>
            {STRINGS.search.older}
          </Link>
        ) : null}
      </div>
    </>
  );
}
