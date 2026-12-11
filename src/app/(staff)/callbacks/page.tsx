import { PhoneCall } from 'lucide-react';
import type { Metadata } from 'next';
import { EmptyState } from '@/components/app/empty-state';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/app/action-form';
import { PageTitle, Panel } from '@/components/app/panel';
import { TicketTag } from '@/components/app/ticket-tag';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { getBusiness } from '@/server/services/tenancy';
import { listOpenCallbacks } from '@/server/services/tracking';
import { formatDateTime } from '@/shared/domain/dates';
import { can } from '@/shared/permissions/can';
import { fmt } from '@/shared/strings/en';
import { callbackDoneAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.callbacks.title };
}

/** Everyone waiting for a call, from the tracking page or the voice agent (spec §8). */
export default async function CallbacksPage() {
  const STRINGS = await getStrings();
  const c = STRINGS.callbacks;
  const { actor } = await requireSession();
  if (!can(actor, 'callback.manage')) notFound();
  const [rows, { timezone }] = await Promise.all([listOpenCallbacks(actor), getBusiness(actor)]);

  return (
    <>
      <PageTitle>{c.title}</PageTitle>
      <p className="-mt-2 mb-4 text-sm text-muted-foreground">{c.hint}</p>
      <Panel>
        {rows.length === 0 ? (
          <EmptyState icon={PhoneCall} message={c.empty} />
        ) : (
          <ul className="flex flex-col divide-y">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-wrap items-start gap-3 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <Link href={`/tickets/${row.ticketId}`} aria-label={`${c.open} ${row.ticketNumber}`}>
                      <TicketTag number={row.ticketNumber} />
                    </Link>
                    <span className="font-medium">{row.customerName}</span>
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-semibold ${row.kind === 'message' ? 'bg-primary/10 text-primary' : 'bg-warning-surface text-warning'}`}
                    >
                      {c.kind[row.kind as keyof typeof c.kind] ?? row.kind}
                    </span>
                    <span className="rounded bg-muted px-2 py-0.5 text-xs">
                      {c.source[row.source as keyof typeof c.source] ?? row.source}
                    </span>
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {formatDateTime(row.createdAt, timezone)}
                    {row.preferredTime ? ` · ${fmt(c.preferred, { time: row.preferredTime })}` : ''}
                  </p>
                  {row.note ? <p className="mt-1 whitespace-pre-wrap">{row.note}</p> : null}
                </div>
                <ActionForm
                  action={callbackDoneAction.bind(null, row.id)}
                  submit={row.kind === 'message' ? c.doneMessage : c.done}
                  variant="outline"
                  label={`${row.kind === 'message' ? c.doneMessage : c.done}: ${row.ticketNumber}`}
                />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
