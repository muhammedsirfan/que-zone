import { AlertTriangle, CheckCircle2, Package, Wrench } from 'lucide-react';
import { StatCard } from '@/components/app/stat-card';
import { TicketList } from '@/components/app/ticket-list';
import { getStrings } from '@/server/auth/words';
import { searchTickets } from '@/server/services/search';
import { doNextOrder, trend } from '@/shared/domain/dashboard';
import { CardRow, Section } from '../parts';
import { openList, type ViewProps } from './types';

const SHOWN = 8;
/** Enough to sort a technician's whole bench; nobody holds more open jobs than this. */
const BENCH = 100;

/** A technician's own bench: what to pick up next, and what is stuck (spec §5.3). */
export async function MyJobs({ actor, counts, stages, today }: ViewProps) {
  const STRINGS = await getStrings();
  const text = STRINGS.dashboard.myJobs;
  const mine = (await searchTickets(actor, { technician: actor.userId!, open: '1' }, BENCH)).tickets;
  const next = doNextOrder(
    mine.filter((t) => !t.onHold),
    today,
  );
  const held = doNextOrder(
    mine.filter((t) => t.onHold),
    today,
  );
  const mineList = openList(`technician=${actor.userId}`);

  return (
    <>
      <CardRow>
        <li>
          <StatCard href={mineList} label={text.open} value={counts.mine} icon={Wrench} />
        </li>
        <li>
          <StatCard
            href={openList('overdue=1')}
            label={STRINGS.dashboard.overdue}
            value={counts.overdue}
            icon={AlertTriangle}
            tone={counts.overdue > 0 ? 'danger' : 'neutral'}
          />
        </li>
        <li>
          <StatCard
            href={openList('parts=1')}
            label={text.parts}
            value={counts.waitingParts}
            icon={Package}
            tone={counts.waitingParts > 0 ? 'warning' : 'neutral'}
          />
        </li>
        <li>
          <StatCard
            label={text.done}
            value={counts.doneThisWeek}
            icon={CheckCircle2}
            trend={{
              ...trend(counts.doneThisWeek, counts.doneLastWeek),
              text: STRINGS.dashboard.vsLastWeek,
              goodWhen: 'up',
            }}
          />
        </li>
      </CardRow>

      <Section title={text.doNext} href={next.length > SHOWN ? mineList : undefined}>
        <TicketList tickets={next.slice(0, SHOWN)} stages={stages} empty={text.doNextEmpty} />
      </Section>
      {held.length > 0 ? (
        <Section title={text.held} href={held.length > SHOWN ? openList('hold=1') : undefined}>
          <TicketList tickets={held.slice(0, SHOWN)} stages={stages} empty={text.doNextEmpty} />
        </Section>
      ) : null}
    </>
  );
}
