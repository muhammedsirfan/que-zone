import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/app/page-header';
import { TicketList } from '@/components/app/ticket-list';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { searchTickets } from '@/server/services/search';
import { listTechnicians } from '@/server/services/users';
import { listStages } from '@/server/services/workflow';
import { can, scopeOf } from '@/shared/permissions/can';
import { TicketFilterSchema, type TicketFilter } from '@/shared/schemas/search';
import { getBusinessToday, getStrings } from '@/server/auth/words';
import { isOverdue } from '@/shared/domain/dates';
import { fmt } from '@/shared/strings/en';
import { SearchForm } from './search-form';
import { TicketBoard, type BoardTicket } from './ticket-board';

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

const BOARD_SIZE = 100;

const pageLink = 'min-h-11 content-center rounded-xl border bg-card shadow-sm px-4 text-primary';

export default async function TicketsPage({ searchParams }: PageProps<'/tickets'>) {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  // A hand-typed address with nonsense in it shows the unfiltered list.
  const filter = TicketFilterSchema.safeParse(await searchParams).data ?? {};
  const board = filter.view === 'board';
  // The board shows every open ticket at once, so it asks for more than one page of the list.
  const { tickets, nextBefore } = await orNotFound(
    board ? searchTickets(actor, { ...filter, open: true }, BOARD_SIZE) : searchTickets(actor, filter),
  );
  const stages = await listStages(actor);
  const steps = [...new Map(stages.map((s) => [s.key, s])).values()];
  const { before, view: _view, ...criteria } = filter;
  const filtered = Object.keys(criteria).length > 0;
  const withView = (next?: 'board') => address({ ...criteria, ...(next ? { view: next } : {}) });
  const today = await getBusinessToday();
  const cards: BoardTicket[] = tickets.map((t) => ({
    id: t.id,
    ticketNumber: t.ticketNumber,
    stageKey: t.stageKey,
    title: [t.itemBrand, t.itemModel, t.itemType].filter(Boolean).join(' '),
    customerName: t.customerName,
    technicianName: t.technicianName,
    priority: t.priority,
    onHold: t.onHold,
    awaitingParts: t.holdReason === 'waiting_parts',
    expectedDate: t.expectedDate,
    overdue: isOverdue(t.expectedDate, !!t.closedAt, today),
  }));
  const toggle = (active: boolean) =>
    `inline-flex min-h-11 items-center rounded-lg border px-4 text-sm font-medium ${
      active ? 'bg-primary text-primary-foreground' : 'bg-card'
    }`;

  return (
    <>
      <PageHeader title={STRINGS.tickets.title} description={STRINGS.tickets.hint} />
      <nav aria-label={STRINGS.tickets.views} className="mb-3 flex gap-2">
        <Link href={withView()} aria-current={board ? undefined : 'page'} className={toggle(!board)}>
          {STRINGS.tickets.viewList}
        </Link>
        <Link href={withView('board')} aria-current={board ? 'page' : undefined} className={toggle(board)}>
          {STRINGS.tickets.viewBoard}
        </Link>
      </nav>
      <SearchForm
        filter={filter}
        stages={steps}
        technicians={scopeOf(actor, 'ticket.read') === 'all' ? await listTechnicians(actor) : null}
      />
      {board ? (
        <>
          <TicketBoard steps={steps.filter((s) => !s.closesOnEnter)} tickets={cards} />
          {nextBefore ? (
            <p className="text-sm text-muted-foreground">
              {fmt(STRINGS.tickets.boardMore, { n: BOARD_SIZE })}
            </p>
          ) : null}
        </>
      ) : (
        <TicketList
          tickets={tickets}
          stages={stages}
          empty={filtered ? STRINGS.search.noMatch : STRINGS.tickets.empty}
          emptyAction={
            !filtered && can(actor, 'ticket.create')
              ? { href: '/tickets/new', label: STRINGS.nav.newTicket }
              : undefined
          }
        />
      )}
      <div className={board ? 'hidden' : 'mt-4 flex justify-between gap-3'}>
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
