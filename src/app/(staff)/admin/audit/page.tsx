import { History } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { EmptyState } from '@/components/app/empty-state';
import { PageTitle, Panel } from '@/components/app/panel';
import { buttonVariants } from '@/components/ui/button';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { listAuditLog, type AuditRow } from '@/server/services/audit';
import { getBusiness } from '@/server/services/tenancy';
import { formatDateTime } from '@/shared/domain/dates';
import { can } from '@/shared/permissions/can';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.audit.title };
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Who changed what, and when (Q127). Values are shown as stored, already masked. */
export default async function AuditPage({ searchParams }: PageProps<'/admin/audit'>) {
  const STRINGS = await getStrings();
  const text = STRINGS.audit;
  const { actor } = await requireSession();
  if (!can(actor, 'audit.read')) notFound();
  const params = await searchParams;
  const entity = one(params.entity);
  const before = one(params.before);
  const [{ rows, nextBefore, entityTypes }, { timezone }] = await Promise.all([
    listAuditLog(actor, { entity, before }),
    getBusiness(actor),
  ]);

  const who = (row: AuditRow) => row.actorName ?? text.actors[row.actorType];
  const what = (row: AuditRow) => text.actions[row.action] ?? row.action;
  const show = (value: unknown) => JSON.stringify(value, null, 2);

  return (
    <>
      <PageTitle>{text.title}</PageTitle>
      <p className="mb-4 max-w-3xl text-sm text-muted-foreground">{text.intro}</p>
      <form method="get" className="mb-4 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm font-medium">
          {text.filter}
          <select
            name="entity"
            defaultValue={entity ?? ''}
            className="h-11 rounded-lg border border-input bg-card px-3 text-sm"
          >
            <option value="">{text.all}</option>
            {entityTypes.map((type) => (
              <option key={type} value={type}>
                {text.entities[type] ?? type}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={buttonVariants({ variant: 'outline', className: 'h-11 px-4' })}>
          {STRINGS.common.search}
        </button>
      </form>

      {rows.length === 0 ? (
        <EmptyState icon={History} message={text.empty} />
      ) : (
        <Panel>
          <ul className="flex flex-col divide-y">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 py-3 text-sm">
                <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-medium">{what(row)}</span>
                  <span className="text-muted-foreground">{who(row)}</span>
                  <time className="text-xs text-muted-foreground" dateTime={row.occurredAt.toISOString()}>
                    {formatDateTime(row.occurredAt, timezone)}
                  </time>
                  {row.entityType === 'ticket' ? (
                    <Link
                      href={`/tickets/${row.entityId}`}
                      className="text-xs font-medium text-primary underline"
                    >
                      {text.open}
                    </Link>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {text.entities[row.entityType] ?? row.entityType}
                    </span>
                  )}
                </p>
                {row.before || row.after ? (
                  <details>
                    <summary className="flex min-h-11 cursor-pointer items-center text-xs text-primary">
                      {text.details}
                    </summary>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {row.before ? (
                        <div className="min-w-0">
                          <p className="text-xs font-medium">{text.before}</p>
                          <pre className="overflow-x-auto rounded-md bg-muted p-2 text-xs">
                            {show(row.before)}
                          </pre>
                        </div>
                      ) : null}
                      {row.after ? (
                        <div className="min-w-0">
                          <p className="text-xs font-medium">{text.after}</p>
                          <pre className="overflow-x-auto rounded-md bg-muted p-2 text-xs">
                            {show(row.after)}
                          </pre>
                        </div>
                      ) : null}
                    </div>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <nav className="mt-4 flex flex-wrap gap-2" aria-label={text.title}>
        {before ? (
          <Link
            href={entity ? `/admin/audit?entity=${entity}` : '/admin/audit'}
            className={buttonVariants({ variant: 'outline', className: 'h-11 px-4' })}
          >
            {text.newest}
          </Link>
        ) : null}
        {nextBefore ? (
          <Link
            href={`/admin/audit?${new URLSearchParams({ ...(entity ? { entity } : {}), before: nextBefore })}`}
            className={buttonVariants({ variant: 'outline', className: 'h-11 px-4' })}
          >
            {text.older}
          </Link>
        ) : null}
      </nav>
    </>
  );
}
