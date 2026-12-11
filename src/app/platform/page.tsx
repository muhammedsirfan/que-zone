import {
  AlertTriangle,
  Building2,
  CalendarClock,
  ChevronRight,
  CircleDollarSign,
  Plus,
  ShieldOff,
} from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ColumnChart } from '@/components/app/charts';
import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { Panel } from '@/components/app/panel';
import { StatCard } from '@/components/app/stat-card';
import { buttonVariants } from '@/components/ui/button';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { getGrowth, getOverview, listActivity, type CompanyRow } from '@/server/services/platform';
import { formatMoney } from '@/shared/domain/money';
import { fmt, STRINGS } from '@/shared/strings/en';
import { activityLabel, companyStatusLabel, formatDateTime, formatDay, StateChip } from './parts';

export const metadata: Metadata = { title: STRINGS.platform.title };

const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const ATTENTION_SHOWN = 8;
const NEWEST = 5;
const LATEST = 8;

/** What to do about a company that needs attention: the one link that deals with it. */
function fix(company: CompanyRow): { href: string; label: string } {
  const d = STRINGS.platform.dashboard;
  if (company.warnings.includes('payment_due'))
    return { href: '/platform/billing?show=overdue', label: d.markPaid };
  if (company.warnings.includes('low_balance') || company.warnings.includes('voice_blocked')) {
    return { href: `/platform/companies/${company.id}?tab=voice`, label: d.topUp };
  }
  return { href: `/platform/companies/${company.id}`, label: d.open };
}

/** The platform owner's home (spec §5.4): money, trials, what needs a hand, and what changed lately. */
export default async function PlatformPage() {
  const { context } = await requirePlatformAdmin();
  const overview = await getOverview(context);
  const [growth, activity] = await Promise.all([getGrowth(context, overview), listActivity(context)]);
  const text = STRINGS.platform;
  const o = text.overview;
  const d = text.dashboard;
  const g = STRINGS.growth;
  const month = (key: string) => monthLabel.format(new Date(`${key}-01T00:00:00Z`));
  const attention = overview.companies.filter((c) => c.warnings.some((w) => w !== 'inactive'));
  const paying = overview.counts.active + overview.counts.pastDue;
  const newest = overview.companies.slice(0, NEWEST);

  return (
    <>
      <PageHeader
        title={text.nav.companies}
        description={o.hint}
        actions={
          <Link href="/platform/new" className={buttonVariants({ className: 'h-11 gap-2 px-4' })}>
            <Plus aria-hidden className="size-4" />
            {text.newBusiness}
          </Link>
        }
      />

      <ul className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5 lg:gap-4">
        <li className="col-span-2 lg:col-span-1">
          <StatCard
            label={o.mrr}
            value={formatMoney(overview.mrrMinor, overview.currency)}
            note={o.mrrHint}
            icon={CircleDollarSign}
          />
        </li>
        <li>
          <StatCard
            href="/platform/companies?status=active"
            label={d.paying}
            value={paying}
            note={fmt(d.payingNote, { n: overview.counts.total })}
            icon={Building2}
          />
        </li>
        <li>
          <StatCard
            href="/platform/companies?status=trialing"
            label={d.trialsEnding}
            value={overview.counts.trialsEnding}
            note={d.trialsEndingNote}
            icon={CalendarClock}
            tone={overview.counts.trialsEnding > 0 ? 'info' : 'neutral'}
          />
        </li>
        <li>
          <StatCard
            href="/platform/billing?show=overdue"
            label={o.pastDue}
            value={overview.counts.pastDue}
            note={d.pastDueNote}
            icon={AlertTriangle}
            tone={overview.counts.pastDue > 0 ? 'warning' : 'neutral'}
          />
        </li>
        <li>
          <StatCard
            href="/platform/companies?status=suspended"
            label={o.suspended}
            value={overview.counts.suspended}
            note={d.suspendedNote}
            icon={ShieldOff}
            tone={overview.counts.suspended > 0 ? 'danger' : 'neutral'}
          />
        </li>
      </ul>

      <div className="mb-6 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <section>
          <h2 className="mb-3 text-base font-medium">{o.attention}</h2>
          {attention.length === 0 ? (
            <EmptyState icon={Building2} message={o.nothing} />
          ) : (
            <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-card">
              {attention.slice(0, ATTENTION_SHOWN).map((company) => {
                const action = fix(company);
                return (
                  <li key={company.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                    <AlertTriangle aria-hidden className="size-4 shrink-0 text-warning" />
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/platform/companies/${company.id}`}
                        className="font-medium hover:underline"
                      >
                        {company.name}
                      </Link>
                      <p className="text-muted-foreground">
                        {company.warnings
                          .filter((w) => w !== 'inactive')
                          .map((w) => STRINGS.platform.warnings[w])
                          .join(' ')}
                      </p>
                    </div>
                    <Link
                      href={action.href}
                      aria-label={`${action.label}: ${company.name}`}
                      className={buttonVariants({ variant: 'outline', className: 'h-11' })}
                    >
                      {action.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {attention.length > ATTENTION_SHOWN ? (
            <Link
              href="/platform/companies?status=attention"
              className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-primary"
            >
              {fmt(o.moreAttention, { n: attention.length })}
            </Link>
          ) : null}
        </section>

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-medium">{d.newest}</h2>
            <Link
              href="/platform/companies"
              className="flex min-h-11 items-center gap-1 text-sm text-primary"
            >
              {d.seeAll}
              <ChevronRight aria-hidden className="size-4" />
            </Link>
          </div>
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-card">
            {newest.map((company) => (
              <li key={company.id}>
                <Link
                  href={`/platform/companies/${company.id}`}
                  className="flex min-h-14 items-center gap-3 px-4 py-2 transition-colors hover:bg-muted/50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{company.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[company.businessType, formatDay(company.createdAt)].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <StateChip status={company.status} label={companyStatusLabel(company.status)} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="mb-6 grid gap-5 lg:grid-cols-2">
        <Panel title={g.mrr}>
          <p className="mb-3 text-sm text-muted-foreground">{g.mrrHint}</p>
          <ColumnChart
            label={g.mrr}
            periods={growth.mrr.map((m) => month(m.month))}
            series={[{ label: g.mrr, color: 'var(--series-1)', values: growth.mrr.map((m) => m.mrrMinor) }]}
            format={(minor) => formatMoney(minor, growth.currency)}
            tableLabels={{ period: g.month, show: STRINGS.reports.showTable }}
          />
        </Panel>
        <Panel title={g.companies}>
          <p className="mb-3 text-sm text-muted-foreground">{g.companiesHint}</p>
          <ColumnChart
            label={g.companies}
            periods={growth.companies.map((m) => month(m.month))}
            series={[
              {
                label: g.newCompanies,
                color: 'var(--series-1)',
                values: growth.companies.map((m) => m.added),
              },
            ]}
            tableLabels={{ period: g.month, show: STRINGS.reports.showTable }}
          />
        </Panel>
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-medium">{d.latest}</h2>
          <Link href="/platform/activity" className="flex min-h-11 items-center gap-1 text-sm text-primary">
            {d.seeAll}
            <ChevronRight aria-hidden className="size-4" />
          </Link>
        </div>
        {activity.length === 0 ? (
          <EmptyState icon={Building2} message={text.activityPage.none} />
        ) : (
          <ul className="divide-y overflow-hidden rounded-2xl border bg-card text-sm shadow-card">
            {activity.slice(0, LATEST).map((row) => (
              <li
                key={`${row.kind}-${row.id}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
              >
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{activityLabel(row)}</span>
                  {row.companyName ? (
                    <span className="text-muted-foreground">{[' ', row.companyName].join('· ')}</span>
                  ) : null}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {formatDateTime(row.occurredAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="mt-8 text-center text-xs text-muted-foreground">{text.cannotSee}</p>
    </>
  );
}
