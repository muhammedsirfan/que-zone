import { ChevronDown } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { cache } from 'react';
import { ActionForm } from '@/components/app/action-form';
import { CheckboxRow, FormRow, NativeSelect } from '@/components/app/form';
import { PageHeader } from '@/components/app/page-header';
import { Panel } from '@/components/app/panel';
import { buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { requirePlatformAdmin } from '@/server/auth/platform';
import type { PlatformContext } from '@/server/services/tenancy';
import { orNotFound } from '@/server/lib/or-not-found';
import { listPlans } from '@/server/services/billing';
import { getCompany, listActivity } from '@/server/services/platform';
import { firstAdmin } from '@/server/services/tenancy';
import { formatDate } from '@/shared/domain/dates';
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
import { SignInLinkBox } from '../../signin-link';
import {
  activityLabel,
  companyStatusLabel,
  formatDateTime,
  one,
  Pills,
  PLATFORM_TZ,
  StateChip,
} from '../../parts';

/** One read of the company for both the tab title and the page. */
const loadCompany = cache((context: PlatformContext, id: string) => getCompany(context, id));

const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export async function generateMetadata({ params }: PageProps<'/platform/companies/[id]'>): Promise<Metadata> {
  const { context } = await requirePlatformAdmin();
  const company = await loadCompany(context, (await params).id).catch(() => null);
  return { title: company?.name ?? STRINGS.platform.title };
}

const major = (minor: number | null | undefined) => (minor == null ? '' : String(minor / 100));

const TABS = ['overview', 'billing', 'voice', 'activity'] as const;
type Tab = (typeof TABS)[number];

export default async function CompanyPage({ params, searchParams }: PageProps<'/platform/companies/[id]'>) {
  const { context } = await requirePlatformAdmin();
  const { id } = await params;
  const query = await searchParams;
  const asked = one(query.tab);
  const openChange = one(query.change) === '1';
  const tab: Tab = (TABS as readonly string[]).includes(asked) ? (asked as Tab) : 'overview';
  const [company, plans, activity, admin] = await Promise.all([
    orNotFound(loadCompany(context, id)),
    listPlans(),
    tab === 'activity' ? listActivity(context, { businessId: id }) : [],
    tab === 'overview' ? firstAdmin(id) : null,
  ]);
  const text = STRINGS.platform.company;
  const tabs = STRINGS.platform.tabs;
  const o = STRINGS.platform.overview;
  const b = STRINGS.billing;
  const sub = company.subscription;
  const currency = sub?.currency ?? 'AED';
  const money = (minor: number) => formatMoney(minor, currency);
  const most = Math.max(1, ...company.ticketsByMonth.map((m) => m.count));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        crumbs={[{ href: '/platform/companies', label: STRINGS.platform.nav.list }]}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {company.name}
            <StateChip status={company.status} label={companyStatusLabel(company.status)} />
          </span>
        }
        description={[company.businessType, company.slug, sub?.planName].filter(Boolean).join(' · ')}
        actions={
          <Link
            href={`/platform/companies/${id}?tab=billing&change=1#plan`}
            className={buttonVariants({ className: 'h-11 px-4' })}
          >
            {sub ? STRINGS.platform.picker.changeTitle : text.start}
          </Link>
        }
      />
      {company.warnings.length > 0 ? (
        <div role="alert" className="rounded-lg border border-warning bg-warning-surface p-4 text-sm">
          <ul>
            {company.warnings.map((w) => (
              <li key={w}>{STRINGS.platform.warnings[w]}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <Pills
        label={tabs.label}
        options={TABS.map((t) => ({
          href: t === 'overview' ? `/platform/companies/${id}` : `/platform/companies/${id}?tab=${t}`,
          label: tabs[t],
          current: t === tab,
        }))}
      />

      {tab === 'overview' ? (
        <Panel title={text.activity}>
          <dl className="mb-5 grid grid-cols-2 gap-3 border-b pb-5 text-sm sm:grid-cols-4">
            <Fact label={text.plan} value={sub ? sub.planName : o.noPlan} />
            <Fact
              label={sub?.trialEndsAt && company.status === 'trialing' ? text.trialEnds : text.periodEnds}
              value={
                !sub
                  ? STRINGS.common.none
                  : sub.trialEndsAt && company.status === 'trialing'
                    ? formatDateTime(sub.trialEndsAt)
                    : formatDate(sub.currentPeriodEnd)
              }
            />
            <Fact label={text.admin} value={admin?.email ?? STRINGS.common.none} />
            <Fact label={text.created} value={formatDateTime(company.createdAt)} />
          </dl>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Fact
              label={o.staff}
              value={
                company.staffLimit === null
                  ? fmt(o.staffNoLimit, { count: company.staffCount })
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
                  <span className="tabular-nums">
                    {monthLabel.format(new Date(`${m.month}-01T00:00:00Z`))}
                  </span>
                  <span className="h-2 rounded bg-primary" style={{ width: `${(m.count / most) * 100}%` }} />
                  <span className="text-right tabular-nums">{m.count}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-xs text-muted-foreground">{text.privacy}</p>
        </Panel>
      ) : null}

      {tab === 'overview' && admin?.pending ? (
        <Panel title={STRINGS.platform.link.title}>
          <SignInLinkBox businessId={id} email={admin.email} />
        </Panel>
      ) : null}

      {tab === 'billing' ? (
        !sub ? (
          <Panel id="plan" title={text.start} className="scroll-mt-6">
            <ActionForm action={startSubscriptionAction.bind(null, id)} submit={text.start}>
              <PlanBandSelect plans={plans} staffCount={company.staffCount} />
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
                {company.status === 'trialing' && sub.trialEndsAt ? (
                  <Fact
                    label={text.trial}
                    value={fmt(text.trialRange, {
                      start: formatDate(sub.currentPeriodStart),
                      end: formatDateTime(sub.trialEndsAt),
                    })}
                    note={text.trialBilling}
                  />
                ) : (
                  <Fact
                    label={b.period}
                    value={fmt(b.periodRange, {
                      start: formatDate(sub.currentPeriodStart),
                      end: formatDate(sub.currentPeriodEnd),
                    })}
                  />
                )}
              </dl>
              <div>
                {company.status === 'trialing' ? (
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
                ) : null}
              </div>
            </Panel>

            <details
              id="plan"
              open={openChange}
              className="group/change scroll-mt-6 rounded-2xl border bg-card shadow-card"
            >
              <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-5 text-base font-medium">
                {text.showChange}
                <ChevronDown
                  aria-hidden
                  className="size-4 transition-transform group-open/change:rotate-180"
                />
              </summary>
              <div className="border-t p-5">
                <p className="mb-4 text-sm text-muted-foreground">{STRINGS.platform.picker.changeHint}</p>
                <ActionForm
                  action={changePlanAction.bind(null, id)}
                  submit={STRINGS.platform.picker.changeSubmit}
                  confirm={STRINGS.platform.picker.changeConfirm}
                >
                  <PlanBandSelect
                    plans={plans}
                    current={{
                      planId: sub.planId,
                      bandId: sub.bandId,
                      monthlyPriceMinor: sub.monthlyPriceMinor,
                      currency: sub.currency,
                    }}
                    staffCount={company.staffCount}
                  />
                </ActionForm>
              </div>
            </details>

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

            <section
              aria-labelledby="danger-zone"
              className="rounded-2xl border border-destructive/40 bg-card p-5 shadow-card"
            >
              <h2 id="danger-zone" className="text-base font-medium text-destructive">
                {text.danger}
              </h2>
              <p className="mt-1 mb-4 text-sm text-muted-foreground">
                {company.status === 'suspended' ? text.suspendedHint : text.dangerHint}
              </p>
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
            </section>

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
        )
      ) : null}

      {tab === 'voice' ? (
        sub ? (
          <>
            <Panel title={text.voice}>
              <ActionForm
                action={voiceSettingsAction.bind(null, id)}
                submit={STRINGS.common.save}
                className="group/voice flex flex-col gap-4"
              >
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
                  {/* Prepaid only: a balance to warn about. On the invoice, a cap instead. */}
                  <div className="group-has-[option[value=usage]:checked]/voice:hidden">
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
                  </div>
                  <div className="group-has-[option[value=prepaid]:checked]/voice:hidden">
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
                </div>
                <div className="group-has-[option[value=usage]:checked]/voice:hidden">
                  <CheckboxRow name="autoBlock" label={text.autoBlock} defaultChecked={sub.autoBlock} />
                </div>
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
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{o.noPlan}</p>
        )
      ) : null}

      {tab === 'activity' ? (
        <Panel title={tabs.activity}>
          {activity.length === 0 ? (
            <p className="text-sm text-muted-foreground">{STRINGS.platform.activityPage.none}</p>
          ) : (
            <ul className="flex flex-col divide-y text-sm">
              {activity.map((row) => (
                <li key={`${row.kind}-${row.id}`} className="flex flex-wrap gap-x-3 gap-y-1 py-2">
                  <span className="min-w-0 flex-1 font-medium">
                    {activityLabel(row)}
                    {row.amountMinor !== null ? ` · ${money(row.amountMinor)}` : ''}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatDateTime(row.occurredAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      ) : null}
    </div>
  );
}

function Fact({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
      {note ? <dd className="text-xs text-muted-foreground">{note}</dd> : null}
    </div>
  );
}
