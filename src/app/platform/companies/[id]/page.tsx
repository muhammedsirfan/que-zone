import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ActionForm } from '@/components/app/action-form';
import { CheckboxRow, FormRow, NativeSelect } from '@/components/app/form';
import { PageTitle, Panel } from '@/components/app/panel';
import { Input } from '@/components/ui/input';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { orNotFound } from '@/server/lib/or-not-found';
import { listPlans } from '@/server/services/billing';
import { getCompany } from '@/server/services/platform';
import { formatDate, formatDateTime as formatAt } from '@/shared/domain/dates';
import { LedgerList } from '@/components/app/ledger-list';
import { formatMoney } from '@/shared/domain/money';
import { fmt, STRINGS } from '@/shared/strings/en';
import {
  changePlanAction,
  extendTrialAction,
  markPaidAction,
  platformTopUpAction,
  reactivateAction,
  runBillingAction,
  startSubscriptionAction,
  suspendAction,
  voiceSettingsAction,
} from '../../billing-actions';
import { PlanBandSelect } from '../../plan-band-select';

export const metadata: Metadata = { title: STRINGS.platform.title };

/** Platform screens show times in Gulf time, the home of the platform currency (Q108). */
const PLATFORM_TZ = 'Asia/Dubai';
const formatDateTime = (date: Date) => formatAt(date, PLATFORM_TZ);
const major = (minor: number | null | undefined) => (minor == null ? '' : String(minor / 100));

export default async function CompanyPage({ params }: PageProps<'/platform/companies/[id]'>) {
  const { context } = await requirePlatformAdmin();
  const { id } = await params;
  const [company, plans] = await Promise.all([orNotFound(getCompany(context, id)), listPlans()]);
  const text = STRINGS.platform.company;
  const o = STRINGS.platform.overview;
  const b = STRINGS.billing;
  const sub = company.subscription;
  const currency = sub?.currency ?? 'AED';
  const money = (minor: number) => formatMoney(minor, currency);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-5">
      <Link
        href="/platform"
        className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {text.back}
      </Link>
      <div>
        <PageTitle>{company.name}</PageTitle>
        <p className="-mt-3 text-sm text-muted-foreground">
          {[company.businessType, company.slug, b.statuses[company.status as keyof typeof b.statuses]]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      {company.warnings.length > 0 ? (
        <ul role="alert" className="rounded-lg border border-warning bg-warning-surface p-4 text-sm">
          {company.warnings.map((w) => (
            <li key={w}>{b.warnings[w]}</li>
          ))}
        </ul>
      ) : null}

      <Panel title={text.activity}>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <Fact
            label={o.staff}
            value={
              company.staffLimit === null
                ? String(company.staffCount)
                : fmt(o.staffOf, { count: company.staffCount, limit: company.staffLimit })
            }
          />
          <Fact label={o.ticketsMonth} value={String(company.ticketsThisMonth)} />
          <Fact label={o.openTickets} value={String(company.openTickets)} />
          <Fact
            label={o.lastActivity}
            value={company.lastActivityAt ? formatDateTime(company.lastActivityAt) : o.never}
          />
        </dl>
        <h3 className="mt-5 mb-2 text-sm font-medium">{text.byMonth}</h3>
        {company.ticketsByMonth.length === 0 ? (
          <p className="text-sm text-muted-foreground">{text.noTickets}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {company.ticketsByMonth.map((m) => (
              <li key={m.month} className="grid grid-cols-[5rem_1fr_3rem] items-center gap-3">
                <span className="tabular-nums">{m.month}</span>
                <span
                  className="h-2 rounded bg-primary"
                  style={{ width: `${Math.min(100, m.count * 3)}%` }}
                />
                <span className="text-right tabular-nums">{m.count}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-xs text-muted-foreground">{text.privacy}</p>
      </Panel>

      {!sub ? (
        <Panel title={text.start}>
          <ActionForm action={startSubscriptionAction.bind(null, id)} submit={text.start}>
            <PlanBandSelect id="start-plan" plans={plans} />
            <FormRow id="start-trial" label={STRINGS.platform.trialDays}>
              <Input
                id="start-trial"
                name="trialDays"
                type="number"
                min={0}
                max={90}
                defaultValue={14}
                className="w-28"
              />
            </FormRow>
          </ActionForm>
        </Panel>
      ) : (
        <>
          <Panel title={text.subscription}>
            <dl className="mb-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              <Fact label={b.plan} value={sub.planName} />
              <Fact label={b.band} value={fmt(b.staffRange, { min: sub.minStaff, max: sub.maxStaff })} />
              <Fact label={b.priceLabel} value={fmt(b.price, { price: money(sub.monthlyPriceMinor) })} />
              <Fact
                label={b.trialEnds}
                value={sub.trialEndsAt ? formatDateTime(sub.trialEndsAt) : STRINGS.common.none}
              />
              <Fact
                label={b.period}
                value={fmt(b.periodRange, {
                  start: formatDate(sub.currentPeriodStart),
                  end: formatDate(sub.currentPeriodEnd),
                })}
              />
            </dl>
            <div className="grid gap-6 md:grid-cols-2">
              <ActionForm action={changePlanAction.bind(null, id)} submit={text.change}>
                <PlanBandSelect id="change-plan" plans={plans} value={`${sub.planId}:${sub.bandId}`} />
              </ActionForm>
              <ActionForm action={extendTrialAction.bind(null, id)} submit={text.extend}>
                <FormRow id="extend-days" label={text.days}>
                  <Input
                    id="extend-days"
                    name="days"
                    type="number"
                    min={1}
                    max={90}
                    defaultValue={14}
                    className="w-28"
                  />
                </FormRow>
              </ActionForm>
            </div>
            <div className="mt-5 border-t pt-4">
              {company.status === 'suspended' ? (
                <ActionForm action={reactivateAction.bind(null, id)} submit={text.reactivate} />
              ) : (
                <ActionForm
                  action={suspendAction.bind(null, id)}
                  submit={text.suspend}
                  variant="destructive"
                  confirm={text.suspendConfirm}
                />
              )}
            </div>
          </Panel>

          <Panel title={text.voice}>
            <ActionForm action={voiceSettingsAction.bind(null, id)} submit={STRINGS.common.save}>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormRow id="voice-mode" label={text.mode}>
                  <NativeSelect id="voice-mode" name="voiceBillingMode" defaultValue={sub.voiceBillingMode}>
                    <option value="prepaid">{text.modes.prepaid}</option>
                    <option value="usage">{text.modes.usage}</option>
                  </NativeSelect>
                </FormRow>
                <FormRow id="voice-rate" label={fmt(text.rate, { currency })}>
                  <Input
                    id="voice-rate"
                    name="voiceRate"
                    type="number"
                    step="0.01"
                    min={0}
                    defaultValue={major(sub.voiceRateMinorPerMin)}
                  />
                </FormRow>
                <FormRow id="voice-threshold" label={fmt(text.threshold, { currency })}>
                  <Input
                    id="voice-threshold"
                    name="lowBalanceThreshold"
                    type="number"
                    step="0.01"
                    min={0}
                    defaultValue={major(sub.lowBalanceThresholdMinor)}
                  />
                </FormRow>
                <FormRow id="voice-cap" label={fmt(text.cap, { currency })}>
                  <Input
                    id="voice-cap"
                    name="usageCap"
                    type="number"
                    step="0.01"
                    min={0}
                    defaultValue={major(sub.usageCapMinor)}
                  />
                </FormRow>
              </div>
              <CheckboxRow name="autoBlock" label={text.autoBlock} defaultChecked={sub.autoBlock} />
            </ActionForm>
          </Panel>

          <Panel title={b.wallet}>
            <p className="mb-4 text-2xl font-semibold tabular-nums">{money(company.balanceMinor)}</p>
            <ActionForm
              action={platformTopUpAction.bind(null, id)}
              submit={text.payment}
              className="grid gap-4 sm:grid-cols-[10rem_1fr] sm:items-end"
            >
              <FormRow id="pay-amount" label={fmt(b.amount, { currency })}>
                <Input id="pay-amount" name="amount" type="number" step="0.01" min={0} />
              </FormRow>
              <FormRow id="pay-note" label={text.note}>
                <Input id="pay-note" name="note" />
              </FormRow>
            </ActionForm>
            <LedgerList rows={company.ledger} money={money} timeZone={PLATFORM_TZ} />
          </Panel>

          <Panel title={b.invoices}>
            <p className="mb-3 text-sm text-muted-foreground">
              {fmt(text.unbilled, { amount: money(company.unbilledUsageMinor) })}
            </p>
            <ActionForm
              action={runBillingAction.bind(null, id)}
              submit={text.runBilling}
              variant="outline"
              confirm={text.runConfirm}
            />
            <ul className="mt-4 flex flex-col divide-y text-sm">
              {company.invoices.length === 0 ? (
                <li className="py-2 text-muted-foreground">{b.noInvoices}</li>
              ) : null}
              {company.invoices.map((invoice) => (
                <li key={invoice.id} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="flex-1">
                    {fmt(b.periodRange, {
                      start: formatDate(invoice.periodStart),
                      end: formatDate(invoice.periodEnd),
                    })}
                    <span className="block text-xs text-muted-foreground">
                      {fmt(b.due, { date: formatDateTime(invoice.dueAt) })}
                    </span>
                  </span>
                  <span className="tabular-nums">{money(invoice.totalMinor)}</span>
                  <span className="rounded bg-muted px-2 py-0.5 text-xs">
                    {b.invoiceStatus[invoice.status]}
                  </span>
                  {invoice.status === 'open' || invoice.status === 'overdue' ? (
                    <ActionForm
                      action={markPaidAction.bind(null, invoice.id)}
                      submit={text.markPaid}
                      variant="outline"
                      className="flex"
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title={text.history}>
            <ul className="flex flex-col gap-1 text-sm">
              {company.events.map((event, index) => (
                <li key={index} className="flex gap-3">
                  <span className="text-muted-foreground tabular-nums">
                    {formatDateTime(event.occurredAt)}
                  </span>
                  <span>{text.eventTypes[event.type as keyof typeof text.eventTypes] ?? event.type}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </>
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
