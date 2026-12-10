import { AlertTriangle, CheckCircle2, Clock, Ticket } from 'lucide-react';
import Link from 'next/link';
import { EmptyState } from '@/components/app/empty-state';
import { StatCard } from '@/components/app/stat-card';
import { TicketList } from '@/components/app/ticket-list';
import { getStrings } from '@/server/auth/words';
import { getReport } from '@/server/services/reports';
import { searchTickets } from '@/server/services/search';
import type { TicketSummary } from '@/server/services/tickets';
import { daysBefore, trend } from '@/shared/domain/dashboard';
import { fmt } from '@/shared/strings/en';
import { ByStep } from '../counts';
import { Bars, CardRow, Section } from '../parts';
import { openList, type ViewProps } from './types';

const PER_GROUP = 5;
const TURNAROUND_DAYS = 30;

/** Managers and admins: the whole shop this week, and what needs a hand (spec §5.3). */
export async function ShopFloor({ actor, counts, stages, today }: ViewProps) {
  const STRINGS = await getStrings();
  const text = STRINGS.dashboard.shop;
  const open = counts.stages.reduce((sum, stage) => sum + stage.count, 0);
  const [report, late, held, nobody] = await Promise.all([
    // A week is often too few finished jobs for a steady number, so turnaround and workload read 30 days.
    getReport(actor, { from: daysBefore(today, TURNAROUND_DAYS - 1), to: today }),
    searchTickets(actor, { overdue: '1', open: '1' }),
    searchTickets(actor, { hold: '1', open: '1' }),
    searchTickets(actor, { unassigned: '1', open: '1' }),
  ]);

  // Most urgent first, and a ticket appears only once.
  const shown = new Set<string>();
  const take = (tickets: TicketSummary[]) => {
    const fresh = tickets.filter((t) => !shown.has(t.id)).slice(0, PER_GROUP);
    for (const t of fresh) shown.add(t.id);
    return fresh;
  };
  const groups = [
    { title: STRINGS.dashboard.overdue, href: openList('overdue=1'), all: late.tickets.length },
    { title: STRINGS.dashboard.onHold, href: openList('hold=1'), all: held.tickets.length },
    { title: text.unassigned, href: openList('unassigned=1'), all: nobody.tickets.length },
  ]
    .map((group, i) => ({ ...group, tickets: take([late, held, nobody][i]!.tickets) }))
    .filter((group) => group.tickets.length > 0);

  const median = report.totals.turnaroundMedianDays;
  const workload = report.workload
    .filter((row) => row.open > 0)
    .map((row, i) => ({ key: row.name ?? `nobody-${i}`, label: row.name ?? text.nobody, count: row.open }));

  return (
    <>
      <CardRow>
        <li>
          <StatCard href="/tickets?open=1" label={STRINGS.dashboard.open} value={open} icon={Ticket} />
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
            href="/reports"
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
        <li>
          <StatCard
            href="/reports"
            label={text.turnaround}
            value={median === null ? '–' : fmt(text.days, { days: median })}
            note={median === null ? text.noTurnaround : text.turnaroundNote}
            icon={Clock}
          />
        </li>
      </CardRow>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Section title={text.attention}>
          {groups.length === 0 ? (
            <EmptyState icon={CheckCircle2} message={text.attentionEmpty} />
          ) : (
            <div className="flex flex-col gap-4">
              {groups.map((group) => (
                <div key={group.title}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3 className="text-sm text-muted-foreground">{group.title}</h3>
                    {group.all > PER_GROUP ? (
                      <Link
                        href={group.href}
                        aria-label={`${STRINGS.dashboard.seeAll}: ${group.title}`}
                        className="flex min-h-11 items-center rounded-md px-2 text-sm text-primary hover:underline"
                      >
                        {STRINGS.dashboard.seeAll}
                      </Link>
                    ) : null}
                  </div>
                  <TicketList tickets={group.tickets} stages={stages} empty={STRINGS.tickets.empty} />
                </div>
              ))}
            </div>
          )}
        </Section>

        <div className="flex flex-col gap-6">
          {workload.length > 0 ? (
            <section className="rounded-2xl border bg-card p-5 shadow-card">
              <h2 className="mb-3 text-base font-medium">{text.workload}</h2>
              <Bars rows={workload} />
            </section>
          ) : null}
          <ByStep stages={counts.stages} />
        </div>
      </div>
    </>
  );
}
