import { PlusCircle, Ticket } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/app/panel';
import { TicketList } from '@/components/app/ticket-list';
import { requireSession } from '@/server/auth/actor';
import { dashboardCounts } from '@/server/services/search';
import { listTickets } from '@/server/services/tickets';
import { listStages } from '@/server/services/workflow';
import { can, scopeOf } from '@/shared/permissions/can';
import { fmt, STRINGS } from '@/shared/strings/en';
import { Counts } from './counts';

export const metadata: Metadata = { title: STRINGS.dashboard.title };

function Action({
  href,
  title,
  hint,
  icon,
  primary,
}: {
  href: string;
  title: string;
  hint: string;
  icon: React.ReactNode;
  primary?: boolean;
}) {
  return (
    <Link
      href={href}
      className={
        primary
          ? 'flex items-center gap-4 rounded-2xl bg-primary p-5 text-primary-foreground'
          : 'flex items-center gap-4 rounded-2xl border bg-card p-5 hover:border-primary'
      }
    >
      {icon}
      <span>
        <span className="block text-lg font-semibold">{title}</span>
        <span className={primary ? 'block text-sm' : 'block text-sm text-muted-foreground'}>{hint}</span>
      </span>
    </Link>
  );
}

export default async function DashboardPage() {
  const { actor, member, roleNames } = await requireSession();
  const reads = !!scopeOf(actor, 'ticket.read');
  const latest = reads ? (await listTickets(actor)).slice(0, 4) : [];
  const counts = reads && scopeOf(actor, 'dashboard.view') ? await dashboardCounts(actor) : null;
  return (
    <>
      <PageTitle>{STRINGS.dashboard.title}</PageTitle>
      <p>{fmt(STRINGS.dashboard.welcome, { name: member.displayName })}</p>
      <p className="text-sm text-muted-foreground">
        {fmt(STRINGS.dashboard.roles, { roles: roleNames.join(', ') })}
      </p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {can(actor, 'ticket.create') ? (
          <Action
            primary
            href="/tickets/new"
            title={STRINGS.dashboard.newTicket}
            hint={STRINGS.dashboard.newTicketHint}
            icon={<PlusCircle aria-hidden className="size-8 shrink-0" />}
          />
        ) : null}
        {reads ? (
          <Action
            href="/tickets"
            title={STRINGS.dashboard.allTickets}
            hint={STRINGS.dashboard.allTicketsHint}
            icon={<Ticket aria-hidden className="size-8 shrink-0 text-primary" />}
          />
        ) : null}
      </div>
      {counts && actor.userId ? <Counts counts={counts} userId={actor.userId} /> : null}
      {reads ? (
        <>
          <h2 className="mt-8 mb-3 text-lg font-semibold">{STRINGS.dashboard.latest}</h2>
          <TicketList tickets={latest} stages={await listStages(actor)} empty={STRINGS.tickets.empty} />
        </>
      ) : null}
    </>
  );
}
