import { CalendarPlus, CheckCircle2, Hourglass, PackageCheck, PhoneCall } from 'lucide-react';
import Link from 'next/link';
import { ActionForm } from '@/components/app/action-form';
import { EmptyState } from '@/components/app/empty-state';
import { StatCard } from '@/components/app/stat-card';
import { TicketList } from '@/components/app/ticket-list';
import { TicketTag } from '@/components/app/ticket-tag';
import { getStrings } from '@/server/auth/words';
import { searchTickets } from '@/server/services/search';
import { listOpenCallbacks } from '@/server/services/tracking';
import { enteredStepAt } from '@/server/services/workflow';
import { daysBetween } from '@/shared/domain/dashboard';
import { formatDateTime, toZonedInput } from '@/shared/domain/dates';
import { can } from '@/shared/permissions/can';
import { fmt } from '@/shared/strings/en';
import { callbackDoneAction } from '../../callbacks/actions';
import { CardRow, Section } from '../parts';
import { openList, stepCount, type ViewProps } from './types';

const SHOWN = 5;

/** Reception: what is waiting at the counter (spec §5.3). */
export async function FrontDesk({ actor, counts, stages, timezone, today }: ViewProps) {
  const STRINGS = await getStrings();
  const text = STRINGS.dashboard.frontDesk;
  const callsAllowed = can(actor, 'callback.manage');
  const [ready, approval, callbacks] = await Promise.all([
    searchTickets(actor, { stage: 'handover', open: '1' }),
    searchTickets(actor, { stage: 'approval', open: '1' }),
    callsAllowed ? listOpenCallbacks(actor) : [],
  ]);

  // Oldest first: the one that has waited longest is the one to chase.
  const since = await enteredStepAt(
    actor,
    approval.tickets.map((t) => t.id),
  );
  const waitedDays = (id: string) => {
    const at = since.get(id);
    return at ? daysBetween(toZonedInput(at, timezone).slice(0, 10), today) : 0;
  };
  const asking = [...approval.tickets].sort((a, b) => waitedDays(b.id) - waitedDays(a.id)).slice(0, SHOWN);
  const notes = new Map(
    asking.map((t) => {
      const days = waitedDays(t.id);
      return [
        t.id,
        days === 0 ? text.sinceToday : days === 1 ? text.oneDayWaiting : fmt(text.daysWaiting, { days }),
      ];
    }),
  );
  const collect = [...ready.tickets].reverse().slice(0, SHOWN);

  return (
    <>
      <CardRow>
        <li>
          <StatCard
            href={`/tickets?from=${today}&to=${today}`}
            label={text.receivedToday}
            value={counts.receivedToday}
            icon={CalendarPlus}
          />
        </li>
        <li>
          <StatCard
            href={openList('stage=handover')}
            label={text.ready}
            value={stepCount(counts, 'handover')}
            icon={PackageCheck}
            tone={stepCount(counts, 'handover') > 0 ? 'success' : 'neutral'}
          />
        </li>
        <li>
          <StatCard
            href={openList('stage=approval')}
            label={text.approval}
            value={stepCount(counts, 'approval')}
            icon={Hourglass}
          />
        </li>
        {callsAllowed ? (
          <li>
            <StatCard
              href="/callbacks"
              label={text.callBack}
              value={callbacks.length}
              icon={PhoneCall}
              tone={callbacks.length > 0 ? 'warning' : 'neutral'}
            />
          </li>
        ) : null}
      </CardRow>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Section
          title={text.readyList}
          href={ready.tickets.length > SHOWN ? openList('stage=handover') : undefined}
        >
          <TicketList tickets={collect} stages={stages} empty={text.readyEmpty} />
        </Section>
        <Section
          title={text.approvalList}
          href={approval.tickets.length > SHOWN ? openList('stage=approval') : undefined}
        >
          <TicketList tickets={asking} stages={stages} empty={text.approvalEmpty} notes={notes} />
        </Section>
      </div>

      {callsAllowed ? (
        <Section title={text.callbacks} href={callbacks.length > SHOWN ? '/callbacks' : undefined}>
          {callbacks.length === 0 ? (
            <EmptyState icon={CheckCircle2} message={text.callbacksEmpty} />
          ) : (
            <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-card">
              {callbacks.slice(0, SHOWN).map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/tickets/${row.ticketId}`}
                        aria-label={`${STRINGS.callbacks.open} ${row.ticketNumber}`}
                      >
                        <TicketTag number={row.ticketNumber} />
                      </Link>
                      <span className="font-medium">{row.customerName}</span>
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTime(row.createdAt, timezone)}
                      {row.preferredTime
                        ? ` · ${fmt(STRINGS.callbacks.preferred, { time: row.preferredTime })}`
                        : ''}
                    </p>
                  </div>
                  <ActionForm
                    action={callbackDoneAction.bind(null, row.id)}
                    submit={STRINGS.callbacks.done}
                    variant="outline"
                    label={`${STRINGS.callbacks.done}: ${row.ticketNumber}`}
                  />
                </li>
              ))}
            </ul>
          )}
        </Section>
      ) : null}
    </>
  );
}
