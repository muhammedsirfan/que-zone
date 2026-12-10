import { CreditCard, Receipt, Sparkles, Users } from 'lucide-react';
import type { Metadata } from 'next';
import { ActionForm } from '@/components/app/action-form';
import { LedgerList } from '@/components/app/ledger-list';
import { PageHeader } from '@/components/app/page-header';
import { Panel } from '@/components/app/panel';
import { PricingCards } from '@/components/app/pricing-cards';
import { StatCard } from '@/components/app/stat-card';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { orNotFound } from '@/server/lib/or-not-found';
import { getBillingView } from '@/server/services/billing';
import { getBusiness } from '@/server/services/tenancy';
import { formatDate, formatDateTime } from '@/shared/domain/dates';
import { formatMoney } from '@/shared/domain/money';
import { CREDIT_PACKS } from '@/shared/schemas/billing';
import { can } from '@/shared/permissions/can';
import { fmt } from '@/shared/strings/en';
import { topUpAction } from './actions';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.billing.title };
}

/** The company's plan, staff limit, AI use this month, AI credits and invoices (spec §8 Billing, M34). */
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
  const hasAi = ent.features.chat || ent.features.voice;

  const ledgerHead = view.ledger.slice(0, 8);
  const ledgerRest = view.ledger.slice(8);
  const staffLimit = ent.staffLimit ?? sub?.maxStaff ?? 0;

  return (
    <>
      <PageHeader title={b.title} description={b.intro} />
      <div className="flex flex-col gap-6">
        {ent.warnings.length > 0 ? (
          <div role="alert" className="rounded-2xl border border-warning/40 bg-warning-surface p-4 text-sm">
            <ul className="flex flex-col gap-1">
              {ent.warnings.map((w) => (
                <li key={w}>{b.warnings[w]}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {!sub ? (
          <Panel>
            <p className="text-sm text-muted-foreground">{b.noPlan}</p>
          </Panel>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <li>
              <StatCard
                label={b.plan}
                value={sub.planName}
                note={
                  sub.trialEndsAt
                    ? `${b.trialEnds}: ${formatDateTime(sub.trialEndsAt, timezone)}`
                    : fmt(b.renews, { date: formatDate(sub.currentPeriodEnd) })
                }
                tone={status === 'past_due' || status === 'suspended' ? 'danger' : 'neutral'}
                icon={CreditCard}
              />
            </li>
            <li>
              <StatCard
                label={b.priceLabel}
                value={money(sub.monthlyPriceMinor)}
                note={`${b.statuses[status]} · ${fmt(b.staffRange, { min: sub.minStaff, max: sub.maxStaff })}`}
                icon={Receipt}
              />
            </li>
            <li>
              <StatCard
                label={b.staffSeats}
                value={fmt(b.staffOf, { count: ent.staffCount, limit: staffLimit })}
                note={<Bar used={ent.staffCount} included={staffLimit} />}
                tone={ent.staffCount > staffLimit ? 'warning' : 'neutral'}
                icon={Users}
              />
            </li>
            <li>
              <StatCard
                label={b.creditsLeft}
                value={hasAi ? money(ent.balanceMinor) : b.notIncluded}
                note={hasAi ? b.wallet : undefined}
                tone={ent.warnings.includes('low_balance') ? 'warning' : 'neutral'}
                icon={Sparkles}
              />
            </li>
          </ul>
        )}

        {sub && hasAi ? (
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <Panel title={b.usageTitle}>
              <div className="flex flex-col gap-5">
                {ent.features.chat ? (
                  <Meter
                    label={fmt(b.chatsUsed, { used: ent.used.chats, included: ent.included.chats })}
                    used={ent.used.chats}
                    included={ent.included.chats}
                  />
                ) : null}
                {ent.features.voice ? (
                  <Meter
                    label={fmt(b.minutesUsed, {
                      used: ent.used.voiceMinutes,
                      included: ent.included.voiceMinutes,
                    })}
                    used={ent.used.voiceMinutes}
                    included={ent.included.voiceMinutes}
                  />
                ) : null}
                <p className="text-sm text-muted-foreground">
                  {ent.features.voice
                    ? fmt(b.extraRates, {
                        chat: money(sub.chatPriceMinor),
                        minute: money(sub.voiceRateMinorPerMin),
                      })
                    : fmt(b.extraChat, { chat: money(sub.chatPriceMinor) })}
                </p>
              </div>
            </Panel>

            <Panel title={b.wallet} description={b.walletHint}>
              <p className="text-4xl font-bold tracking-tight tabular-nums">{money(ent.balanceMinor)}</p>
              {can(actor, 'billing.topup') ? (
                <>
                  <h3 className="mt-6 mb-3 text-sm font-semibold">{b.buyCredits}</h3>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {CREDIT_PACKS.map((amount) => (
                      <ActionForm
                        key={amount}
                        action={topUpAction}
                        submit={fmt(b.pack, { amount: money(amount * 100) })}
                        done={b.toppedUp}
                        variant="outline"
                        className="flex flex-col gap-2 rounded-xl border bg-muted/40 p-3 [&_button]:w-full"
                      >
                        <input type="hidden" name="amount" value={amount} />
                        <span className="text-lg font-bold tabular-nums">{money(amount * 100)}</span>
                      </ActionForm>
                    ))}
                  </div>
                </>
              ) : null}
              <p className="mt-3 text-xs text-muted-foreground">{b.topUpHint}</p>
            </Panel>
          </div>
        ) : null}

        <div className="grid items-start gap-6 lg:grid-cols-2">
          {sub && hasAi ? (
            <Panel title={b.ledger}>
              <LedgerList rows={ledgerHead} money={money} timeZone={timezone} heading={false} />
              {ledgerRest.length > 0 ? (
                <details className="mt-2">
                  <summary className="min-h-11 cursor-pointer content-center text-sm font-medium text-primary">
                    {fmt(b.showAll, { count: view.ledger.length })}
                  </summary>
                  <LedgerList rows={ledgerRest} money={money} timeZone={timezone} heading={false} />
                </details>
              ) : null}
            </Panel>
          ) : null}

          <Panel title={b.invoices}>
            {view.invoices.length === 0 ? (
              <p className="text-sm text-muted-foreground">{b.noInvoices}</p>
            ) : (
              <ul className="flex flex-col divide-y text-sm">
                {view.invoices.map((invoice) => (
                  <li key={invoice.id} className="flex flex-wrap items-center gap-3 py-3">
                    <span className="flex-1">
                      {fmt(b.periodRange, {
                        start: formatDate(invoice.periodStart),
                        end: formatDate(invoice.periodEnd),
                      })}
                      <span className="block text-xs text-muted-foreground">
                        {fmt(b.due, { date: formatDateTime(invoice.dueAt, timezone) })}
                      </span>
                    </span>
                    <span className="font-medium tabular-nums">{money(invoice.totalMinor)}</span>
                    <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">
                      {b.invoiceStatus[invoice.status]}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <section className="mt-2">
          <h2 className="mb-1 text-xl font-bold tracking-tight">{b.otherPlans}</h2>
          <p className="mb-5 text-sm text-muted-foreground">{b.otherPlansHint}</p>
          <PricingCards
            plans={view.plans.map((p) => ({ ...p, bands: p.bands.filter((band) => band.isActive) }))}
            current={sub ? { planId: sub.planId, minStaff: sub.minStaff } : undefined}
          />
        </section>
      </div>
    </>
  );
}

/** A thin bar of used against allowed. */
function Bar({ used, included }: { used: number; included: number }) {
  const share = included > 0 ? Math.min(1, used / included) : 1;
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      <span
        className={`block h-full rounded-full ${used > included ? 'bg-warning' : 'bg-primary'}`}
        style={{ width: `${share * 100}%` }}
      />
    </span>
  );
}

/** Used against included, as a bar. Past the allowance the bar is full. */
function Meter({ label, used, included }: { label: string; used: number; included: number }) {
  const share = included > 0 ? Math.min(1, used / included) : 1;
  return (
    <div>
      <p className="mb-2 text-sm font-medium tabular-nums">{label}</p>
      <div className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
        <div
          className={`h-full rounded-full ${used >= included ? 'bg-warning' : 'bg-primary'}`}
          style={{ width: `${share * 100}%` }}
        />
      </div>
    </div>
  );
}
