import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { TicketList } from '@/components/app/ticket-list';
import { buttonVariants } from '@/components/ui/button';
import { requireSession } from '@/server/auth/actor';
import { dashboardCounts, searchTickets } from '@/server/services/search';
import { listTickets, type TicketSummary } from '@/server/services/tickets';
import { listStages } from '@/server/services/workflow';
import { can, scopeOf } from '@/shared/permissions/can';
import { getStrings } from '@/server/auth/words';
import { fmt } from '@/shared/strings/en';
import { ByStep, Totals } from './counts';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.dashboard.title };
}

const PER_GROUP = 5;
const LATEST = 4;

export default async function DashboardPage() {
  const STRINGS = await getStrings();
  const text = STRINGS.dashboard;
  const { actor, member } = await requireSession();
  const reads = !!scopeOf(actor, 'ticket.read');
  const counts = reads && scopeOf(actor, 'dashboard.view') ? await dashboardCounts(actor) : null;

  // Most urgent first, and a ticket appears only once on the page.
  const shown = new Set<string>();
  const take = (tickets: TicketSummary[], most: number) => {
    const fresh = tickets.filter((t) => !shown.has(t.id)).slice(0, most);
    for (const t of fresh) shown.add(t.id);
    return fresh;
  };
  const waiting = async (filter: Record<string, string>) =>
    take((await searchTickets(actor, { ...filter, open: '1' })).tickets, PER_GROUP);

  const groups =
    reads && actor.userId
      ? [
          { title: text.overdue, tickets: await waiting({ overdue: '1' }) },
          { title: text.onHold, tickets: await waiting({ hold: '1' }) },
          { title: text.mine, tickets: await waiting({ technician: actor.userId }) },
        ].filter((group) => group.tickets.length > 0)
      : [];
  const latest = reads ? take(await listTickets(actor), LATEST) : [];
  const stages = reads ? await listStages(actor) : [];

  return (
    <>
      <h1 className="sr-only">{text.title}</h1>
      <section className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-gradient-to-br from-primary via-primary to-slate-900 p-5 text-primary-foreground shadow-md sm:p-7">
        <div className="min-w-0">
          <p className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {fmt(text.welcome, { name: member.displayName.split(' ')[0] ?? member.displayName })}
          </p>
          {counts ? (
            <p className="mt-1 text-sm text-primary-foreground/80">
              {fmt(text.summary, {
                open: String(counts.stages.reduce((sum, stage) => sum + stage.count, 0)),
                overdue: String(counts.overdue),
                hold: String(counts.onHold),
              })}
            </p>
          ) : null}
        </div>
        {can(actor, 'ticket.create') ? (
          <Link
            href="/tickets/new"
            className={buttonVariants({
              variant: 'secondary',
              className: 'h-11 gap-2 bg-white px-5 text-slate-900 shadow-sm hover:bg-white/90',
            })}
          >
            <Plus aria-hidden className="size-4" />
            {STRINGS.nav.newTicket}
          </Link>
        ) : null}
      </section>

      <div className="flex flex-col gap-6">
        {counts && actor.userId ? <Totals counts={counts} userId={actor.userId} /> : null}

        {reads ? (
          <section>
            <h2 className="mb-3 font-semibold">{text.needsNow}</h2>
            {groups.length === 0 ? (
              <p className="rounded-xl border border-dashed p-4 text-muted-foreground">{text.nothingNow}</p>
            ) : (
              <div className="flex flex-col gap-4">
                {groups.map((group) => (
                  <div key={group.title}>
                    <h3 className="mb-2 text-sm text-muted-foreground">{group.title}</h3>
                    <TicketList tickets={group.tickets} stages={stages} empty={STRINGS.tickets.empty} />
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {counts ? <ByStep stages={counts.stages} /> : null}

        {reads && (latest.length > 0 || shown.size === 0) ? (
          <section>
            <h2 className="mb-3 font-semibold">{text.latest}</h2>
            <TicketList tickets={latest} stages={stages} empty={STRINGS.tickets.empty} />
          </section>
        ) : null}
      </div>
    </>
  );
}
