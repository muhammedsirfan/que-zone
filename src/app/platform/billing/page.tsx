import { ReceiptText } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/app/action-form';
import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { Panel } from '@/components/app/panel';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { getOverview, listAllInvoices, type InvoiceFilter } from '@/server/services/platform';
import { formatDate, toZonedInput } from '@/shared/domain/dates';
import { formatMoney } from '@/shared/domain/money';
import { fmt, STRINGS } from '@/shared/strings/en';
import { markPaidAction, runBillingAction } from '../billing-actions';
import { cell, formatDateTime, one, Pills, PLATFORM_TZ, StateChip, Table } from '../parts';

export const metadata: Metadata = { title: STRINGS.platform.billingPage.title };

const FILTERS = ['due', 'overdue', 'paid', 'all'] as const;

/** Every invoice across companies, and the periods ready to invoice (spec §5.4). */
export default async function PlatformBillingPage(props: PageProps<'/platform/billing'>) {
  const { context } = await requirePlatformAdmin();
  const asked = one((await props.searchParams).show);
  const filter: InvoiceFilter = (FILTERS as readonly string[]).includes(asked)
    ? (asked as InvoiceFilter)
    : 'due';
  const [list, overview] = await Promise.all([listAllInvoices(context, filter), getOverview(context)]);
  const text = STRINGS.platform.billingPage;
  const company = STRINGS.platform.company;
  const b = STRINGS.billing;
  const today = toZonedInput(new Date(), PLATFORM_TZ).slice(0, 10);
  const ended = overview.companies.filter(
    (c) => c.subscription && c.status !== 'suspended' && c.subscription.currentPeriodEnd < today,
  );

  return (
    <>
      <PageHeader title={text.title} description={text.hint} />
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-3">
          <Pills
            label={text.filterLabel}
            options={FILTERS.map((f) => ({
              href: f === 'due' ? '/platform/billing' : `/platform/billing?show=${f}`,
              label: text.filters[f],
              current: f === filter,
            }))}
          />
          {list.length === 0 ? (
            <EmptyState icon={ReceiptText} message={text.none} />
          ) : (
            <Table
              label={b.invoices}
              head={[STRINGS.platform.list.company, text.period, text.amount, text.dueDate, b.status, '']}
            >
              {list.map((invoice) => (
                <tr key={invoice.id}>
                  <td className={cell}>
                    <Link
                      href={`/platform/companies/${invoice.businessId}?tab=billing`}
                      className="font-medium hover:underline"
                    >
                      {invoice.companyName}
                    </Link>
                  </td>
                  <td className={`${cell} text-muted-foreground`}>
                    {fmt(b.periodRange, {
                      start: formatDate(invoice.periodStart),
                      end: formatDate(invoice.periodEnd),
                    })}
                  </td>
                  <td className={`${cell} tabular-nums`}>
                    {formatMoney(invoice.totalMinor, invoice.currency)}
                  </td>
                  <td className={`${cell} text-muted-foreground`}>{formatDateTime(invoice.dueAt)}</td>
                  <td className={cell}>
                    <StateChip status={invoice.status} label={b.invoiceStatus[invoice.status]} />
                  </td>
                  <td className={`${cell} text-right`}>
                    {invoice.status === 'open' || invoice.status === 'overdue' ? (
                      <ActionForm
                        action={markPaidAction.bind(null, invoice.id)}
                        submit={company.markPaid}
                        variant="outline"
                        label={`${company.markPaid}: ${invoice.companyName}`}
                        className="flex justify-end"
                      />
                    ) : null}
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </section>

        <Panel title={text.periodsEnded}>
          <p className="mb-3 text-sm text-muted-foreground">{text.periodsEndedHint}</p>
          {ended.length === 0 ? (
            <p className="text-sm text-muted-foreground">{text.noPeriods}</p>
          ) : (
            <ul className="flex flex-col divide-y text-sm">
              {ended.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <Link
                      href={`/platform/companies/${c.id}?tab=billing`}
                      className="font-medium hover:underline"
                    >
                      {c.name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {fmt(text.periodEnded, { date: formatDate(c.subscription!.currentPeriodEnd) })}
                    </span>
                  </span>
                  <ActionForm
                    action={runBillingAction.bind(null, c.id)}
                    submit={company.runBilling}
                    variant="outline"
                    confirm={company.runConfirm}
                    label={`${company.runBilling}: ${c.name}`}
                  />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
