import { CheckCircle2, PhoneCall, Plus, Rocket } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/app/empty-state';
import { TicketList } from '@/components/app/ticket-list';
import { buttonVariants } from '@/components/ui/button';
import { requireSession } from '@/server/auth/actor';
import { dashboardCounts, searchTickets } from '@/server/services/search';
import { listTickets, type TicketSummary } from '@/server/services/tickets';
import { getOnboarding } from '@/server/services/tenancy';
import { listOpenCallbacks } from '@/server/services/tracking';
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
  const { actor } = await requireSession();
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
  const callbacks = can(actor, 'callback.manage') ? (await listOpenCallbacks(actor)).length : 0;
  const onboarding = can(actor, 'business.settings.manage') ? await getOnboarding(actor) : null;

  return (
    <>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{text.title}</h1>
          {counts ? (
            <p className="mt-1 text-sm text-muted-foreground">
              {fmt(text.summary, {
                open: String(counts.stages.reduce((sum, stage) => sum + stage.count, 0)),
                overdue: String(counts.overdue),
                hold: String(counts.onHold),
              })}
            </p>
          ) : null}
        </div>
        {can(actor, 'ticket.create') ? (
          <Link href="/tickets/new" className={buttonVariants({ className: 'h-11 gap-2 px-5' })}>
            <Plus aria-hidden className="size-4" />
            {STRINGS.nav.newTicket}
          </Link>
        ) : null}
      </header>

      <div className="flex flex-col gap-6">
        {callbacks > 0 ? (
          <Link
            href="/callbacks"
            className="flex min-h-11 items-center gap-3 self-start rounded-lg border border-warning bg-warning-surface px-4 py-2 text-sm font-medium"
          >
            <PhoneCall aria-hidden className="size-4" />
            {fmt(STRINGS.callbacks.waiting, { count: callbacks })}
          </Link>
        ) : null}
        {onboarding?.showCard ? (
          <Link
            href="/welcome"
            className="flex min-h-11 flex-wrap items-center gap-3 rounded-xl border border-primary bg-card px-4 py-3 text-sm"
          >
            <Rocket aria-hidden className="size-5 text-primary" />
            <span className="min-w-0 flex-1">
              {fmt(STRINGS.welcome.card, { done: onboarding.doneCount, total: onboarding.total })}
            </span>
            <span className="font-medium text-primary">{STRINGS.welcome.cardAction}</span>
          </Link>
        ) : null}
        {counts && actor.userId ? <Totals counts={counts} userId={actor.userId} /> : null}

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="flex min-w-0 flex-col gap-6">
            {reads ? (
              <section>
                <h2 className="mb-3 text-base font-medium">{text.needsNow}</h2>
                {groups.length === 0 ? (
                  <EmptyState icon={CheckCircle2} message={text.nothingNow} />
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

            {reads && (latest.length > 0 || shown.size === 0) ? (
              <section>
                <h2 className="mb-3 text-base font-medium">{text.latest}</h2>
                <TicketList tickets={latest} stages={stages} empty={STRINGS.tickets.empty} />
              </section>
            ) : null}
          </div>

          {counts ? <ByStep stages={counts.stages} /> : null}
        </div>
      </div>
    </>
  );
}
