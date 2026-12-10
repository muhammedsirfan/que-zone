import { CheckCircle2 } from 'lucide-react';
import { EmptyState } from '@/components/app/empty-state';
import { TicketList } from '@/components/app/ticket-list';
import { getStrings } from '@/server/auth/words';
import { searchTickets } from '@/server/services/search';
import { listTickets, type TicketSummary } from '@/server/services/tickets';
import { ByStep, Totals } from '../counts';
import type { ViewProps } from './types';

const PER_GROUP = 5;
const LATEST = 4;

/** For a person whose permissions fit none of the views in spec §5.3: what needs doing, then the latest. */
export async function General({ actor, counts, stages }: ViewProps) {
  const STRINGS = await getStrings();
  const text = STRINGS.dashboard;

  // Most urgent first, and a ticket appears only once on the page.
  const shown = new Set<string>();
  const take = (tickets: TicketSummary[], most: number) => {
    const fresh = tickets.filter((t) => !shown.has(t.id)).slice(0, most);
    for (const t of fresh) shown.add(t.id);
    return fresh;
  };
  const waiting = async (filter: Record<string, string>) =>
    take((await searchTickets(actor, { ...filter, open: '1' })).tickets, PER_GROUP);
  const groups = [
    { title: text.overdue, tickets: await waiting({ overdue: '1' }) },
    { title: text.onHold, tickets: await waiting({ hold: '1' }) },
    { title: text.mine, tickets: await waiting({ technician: actor.userId! }) },
  ].filter((group) => group.tickets.length > 0);
  const latest = take(await listTickets(actor), LATEST);

  return (
    <>
      <Totals counts={counts} userId={actor.userId!} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="flex min-w-0 flex-col gap-6">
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
          {latest.length > 0 || shown.size === 0 ? (
            <section>
              <h2 className="mb-3 text-base font-medium">{text.latest}</h2>
              <TicketList tickets={latest} stages={stages} empty={STRINGS.tickets.empty} />
            </section>
          ) : null}
        </div>
        <ByStep stages={counts.stages} />
      </div>
    </>
  );
}
