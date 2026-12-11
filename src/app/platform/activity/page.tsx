import { History } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { z } from 'zod';
import { EmptyState } from '@/components/app/empty-state';
import { AutoSubmitForm } from '@/components/app/auto-submit-form';
import { FormRow, NativeSelect } from '@/components/app/form';
import { PageHeader } from '@/components/app/page-header';
import { Button } from '@/components/ui/button';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { getOverview, listActivity, type ActivityKind } from '@/server/services/platform';
import { formatMoney } from '@/shared/domain/money';
import { STRINGS } from '@/shared/strings/en';
import { activityLabel, cell, formatDateTime, one, Table } from '../parts';

export const metadata: Metadata = { title: STRINGS.platform.activityPage.title };

const KINDS = ['subscription', 'wallet', 'catalogue'] as const;

/** What the platform did, newest first, filtered by company and kind (spec §5.4). */
export default async function PlatformActivityPage(props: PageProps<'/platform/activity'>) {
  const params = await props.searchParams;
  const { context } = await requirePlatformAdmin();
  const companyId = z.uuid().safeParse(one(params.company)).success ? one(params.company) : undefined;
  const kind = (KINDS as readonly string[]).includes(one(params.kind))
    ? (one(params.kind) as ActivityKind)
    : undefined;
  const [rows, overview] = await Promise.all([
    listActivity(context, { businessId: companyId, kind }),
    getOverview(context),
  ]);
  const text = STRINGS.platform.activityPage;
  const companies = [...overview.companies].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <PageHeader title={text.title} description={text.hint} />
      <AutoSubmitForm
        action="/platform/activity"
        className="mb-4 grid gap-3 rounded-2xl border bg-card p-4 shadow-card sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
      >
        <FormRow id="activity-company" label={text.company}>
          <NativeSelect id="activity-company" name="company" defaultValue={companyId ?? ''}>
            <option value="">{text.anyCompany}</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </FormRow>
        <FormRow id="activity-kind" label={text.kind}>
          <NativeSelect id="activity-kind" name="kind" defaultValue={kind ?? ''}>
            <option value="">{text.anyKind}</option>
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {text.kinds[k]}
              </option>
            ))}
          </NativeSelect>
        </FormRow>
        <Button type="submit" className="h-11 px-5">
          {STRINGS.platform.list.show}
        </Button>
      </AutoSubmitForm>

      {rows.length === 0 ? (
        <EmptyState icon={History} message={text.none} />
      ) : (
        <Table label={text.title} head={[STRINGS.audit.when, STRINGS.audit.what, text.company, text.kind]}>
          {rows.map((row) => (
            <tr key={`${row.kind}-${row.id}`}>
              <td className={`${cell} whitespace-nowrap text-muted-foreground tabular-nums`}>
                {formatDateTime(row.occurredAt)}
              </td>
              <td className={cell}>
                <span className="font-medium">{activityLabel(row)}</span>
                {row.amountMinor !== null ? (
                  <span className="text-muted-foreground">
                    {[' ', formatMoney(row.amountMinor, 'AED')].join('· ')}
                  </span>
                ) : null}
                {!row.byPlatform ? (
                  <span className="block text-xs text-muted-foreground">{text.byCompany}</span>
                ) : null}
              </td>
              <td className={cell}>
                {row.businessId ? (
                  <Link href={`/platform/companies/${row.businessId}`} className="hover:underline">
                    {row.companyName}
                  </Link>
                ) : (
                  '–'
                )}
              </td>
              <td className={`${cell} text-muted-foreground`}>{text.kinds[row.kind]}</td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
