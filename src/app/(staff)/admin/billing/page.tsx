import type { Metadata } from 'next';
import { ActionForm } from '@/components/app/action-form';
import { FormRow } from '@/components/app/form';
import { LedgerList } from '@/components/app/ledger-list';
import { PageTitle, Panel } from '@/components/app/panel';
import { Input } from '@/components/ui/input';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { orNotFound } from '@/server/lib/or-not-found';
import { getBillingView } from '@/server/services/billing';
import { getBusiness } from '@/server/services/tenancy';
import { formatDate, formatDateTime } from '@/shared/domain/dates';
import { formatMoney } from '@/shared/domain/money';
import { can } from '@/shared/permissions/can';
import { fmt } from '@/shared/strings/en';
import { topUpAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.billing.title };
}

/** The company's plan, staff limit, invoices and voice wallet (spec §8 Billing). */
export default async function BillingPage() {
  const STRINGS = await getStrings();
  const b = STRINGS.billing;
  const { actor } = await requireSession();
  const view = await orNotFound(getBillingView(actor));
  const { timezone } = await getBusiness(actor);
  const sub = view.subscription;
  const ent = view.entitlements;
  const currency = sub?.currency ?? 'AED';
  const money = (minor: number) => formatMoney(minor, currency);
  const status = ent.managed ? ent.status : 'none';

  return (
    <>
      <PageTitle>{b.title}</PageTitle>
      <div className="flex max-w-3xl flex-col gap-5">
        {ent.warnings.length > 0 ? (
          <div role="alert" className="rounded-lg border border-warning bg-warning-surface p-4 text-sm">
            <ul>
              {ent.warnings.map((w) => (
                <li key={w}>{b.warnings[w]}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <Panel title={b.plan}>
          {!sub ? (
            <p className="text-sm text-muted-foreground">{b.noPlan}</p>
          ) : (
            <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
              <Fact label={b.plan} value={sub.planName} />
              <Fact label={b.status} value={b.statuses[status]} />
              <Fact label={b.band} value={fmt(b.staffRange, { min: sub.minStaff, max: sub.maxStaff })} />
              <Fact label={b.priceLabel} value={fmt(b.price, { price: money(sub.monthlyPriceMinor) })} />
              <Fact
                label={b.staff}
                value={fmt(b.staffOf, { count: ent.staffCount, limit: ent.staffLimit ?? sub.maxStaff })}
              />
              {sub.trialEndsAt ? (
                <Fact label={b.trialEnds} value={formatDateTime(sub.trialEndsAt, timezone)} />
              ) : (
                <Fact
                  label={b.period}
                  value={fmt(b.periodRange, {
                    start: formatDate(sub.currentPeriodStart),
                    end: formatDate(sub.currentPeriodEnd),
                  })}
                />
              )}
              <Fact label={b.voice} value={ent.features.voice ? b.included : b.notIncluded} />
              <Fact label={b.reportsExport} value={ent.features.reportsExport ? b.included : b.notIncluded} />
            </dl>
          )}
        </Panel>

        {sub && ent.features.voice ? (
          <Panel title={b.wallet}>
            <p className="text-sm text-muted-foreground">{b.walletHint}</p>
            <p className="my-3 text-3xl font-semibold tabular-nums">{money(ent.balanceMinor)}</p>
            {can(actor, 'billing.topup') ? (
              <ActionForm
                action={topUpAction}
                submit={b.topUp}
                done={b.toppedUp}
                className="flex flex-wrap items-end gap-3"
              >
                <FormRow id="topup-amount" label={fmt(b.amount, { currency })}>
                  <Input
                    id="topup-amount"
                    name="amount"
                    type="number"
                    step="0.01"
                    min={1}
                    defaultValue={100}
                    className="w-36"
                  />
                </FormRow>
              </ActionForm>
            ) : null}
            <p className="mt-2 text-xs text-muted-foreground">{b.topUpHint}</p>
            <LedgerList rows={view.ledger} money={money} timeZone={timezone} />
          </Panel>
        ) : null}

        <Panel title={b.invoices}>
          {view.invoices.length === 0 ? (
            <p className="text-sm text-muted-foreground">{b.noInvoices}</p>
          ) : (
            <ul className="flex flex-col divide-y text-sm">
              {view.invoices.map((invoice) => (
                <li key={invoice.id} className="flex flex-wrap items-center gap-3 py-2">
                  <span className="flex-1">
                    {fmt(b.periodRange, {
                      start: formatDate(invoice.periodStart),
                      end: formatDate(invoice.periodEnd),
                    })}
                    <span className="block text-xs text-muted-foreground">
                      {fmt(b.due, { date: formatDateTime(invoice.dueAt, timezone) })}
                    </span>
                  </span>
                  <span className="tabular-nums">{money(invoice.totalMinor)}</span>
                  <span className="rounded bg-muted px-2 py-0.5 text-xs">
                    {b.invoiceStatus[invoice.status]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={b.otherPlans}>
          <p className="mb-3 text-sm text-muted-foreground">{b.otherPlansHint}</p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {view.plans.map((plan) => (
              <li key={plan.id} className="rounded-lg border p-4 text-sm">
                <p className="font-semibold">{plan.name}</p>
                <p className="mb-2 text-muted-foreground">{plan.description}</p>
                <ul>
                  {plan.bands
                    .filter((band) => band.isActive)
                    .map((band) => (
                      <li key={band.id} className="flex justify-between gap-3 tabular-nums">
                        <span>{fmt(b.staffRange, { min: band.minStaff, max: band.maxStaff })}</span>
                        <span>
                          {fmt(b.price, { price: formatMoney(band.monthlyPriceMinor, band.currency) })}
                        </span>
                      </li>
                    ))}
                </ul>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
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
