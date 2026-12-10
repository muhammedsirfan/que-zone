import { AlertTriangle, Building2, ChevronRight, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ColumnChart } from '@/components/app/charts';
import { FormRow } from '@/components/app/form';
import { PageHeader } from '@/components/app/page-header';
import { Panel } from '@/components/app/panel';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { getGrowth, getOverview } from '@/server/services/platform';
import { formatDate } from '@/shared/domain/dates';
import { formatMoney } from '@/shared/domain/money';
import { fmt, STRINGS } from '@/shared/strings/en';

export const metadata: Metadata = { title: STRINGS.platform.title };

const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });
const day = (date: Date | null) => (date ? formatDate(date.toISOString().slice(0, 10)) : null);
/** Companies per page, and how many warnings the overview lists before linking to the rest. */
const PAGE_SIZE = 20;
const ATTENTION_SHOWN = 8;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';

export default async function PlatformPage(props: PageProps<'/platform'>) {
  const params = await props.searchParams;
  const query = one(params.q).trim().slice(0, 100);
  const attentionOnly = one(params.show) === 'attention';
  const { context } = await requirePlatformAdmin();
  const overview = await getOverview(context);
  const growth = await getGrowth(context, overview);
  const g = STRINGS.growth;
  const month = (key: string) => monthLabel.format(new Date(`${key}-01T00:00:00Z`));
  const text = STRINGS.platform;
  const o = text.overview;
  const statuses = STRINGS.billing.statuses;
  const attention = overview.companies.filter((c) => c.warnings.length > 0);
  const needle = query.toLowerCase();
  const matching = (attentionOnly ? attention : overview.companies).filter(
    (c) => !needle || c.name.toLowerCase().includes(needle) || c.slug.toLowerCase().includes(needle),
  );
  const pages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(one(params.page), 10) || 1));
  const shown = matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageHref = (n: number) => {
    const next = new URLSearchParams();
    if (query) next.set('q', query);
    if (attentionOnly) next.set('show', 'attention');
    if (n > 1) next.set('page', String(n));
    const search = next.toString();
    return `/platform${search ? `?${search}` : ''}#companies`;
  };
  const stats = [
    { label: o.mrr, value: formatMoney(overview.mrrMinor, overview.currency), hint: o.mrrHint },
    { label: o.companies, value: String(overview.counts.total) },
    { label: o.trials, value: String(overview.counts.trialing) },
    { label: o.pastDue, value: String(overview.counts.pastDue) },
    { label: o.suspended, value: String(overview.counts.suspended) },
  ];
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
      <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-xl border bg-card p-4 shadow-sm">
            <dt className="text-sm text-muted-foreground">{stat.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{stat.value}</dd>
            {stat.hint ? <dd className="mt-1 text-xs text-muted-foreground">{stat.hint}</dd> : null}
          </div>
        ))}
      </dl>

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

      <Panel title={o.attention} className="mb-6">
        {attention.length === 0 ? (
          <p className="text-sm text-muted-foreground">{o.nothing}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {attention.slice(0, ATTENTION_SHOWN).map((company) => (
              <li key={company.id} className="flex flex-wrap items-center gap-2 text-sm">
                <AlertTriangle aria-hidden className="size-4 text-warning" />
                <Link href={`/platform/companies/${company.id}`} className="font-medium text-primary">
                  {company.name}
                </Link>
                <span className="text-muted-foreground">
                  {company.warnings.map((w) => STRINGS.billing.warnings[w]).join(' ')}
                </span>
              </li>
            ))}
          </ul>
        )}
        {attention.length > ATTENTION_SHOWN && !attentionOnly ? (
          <Link
            href="/platform?show=attention#companies"
            className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-primary"
          >
            {fmt(o.moreAttention, { n: attention.length })}
          </Link>
        ) : null}
      </Panel>

      <h2 id="companies" className="mb-3 scroll-mt-4 text-lg font-semibold">
        {text.businesses}
      </h2>
      <form action="/platform#companies" className="mb-4 flex flex-wrap items-end gap-2">
        {attentionOnly ? <input type="hidden" name="show" value="attention" /> : null}
        <div className="min-w-0 flex-1">
          <FormRow id="company-q" label={o.find}>
            <Input
              id="company-q"
              name="q"
              type="search"
              defaultValue={query}
              placeholder={o.findHint}
              className="h-11"
            />
          </FormRow>
        </div>
        <Button type="submit" className="h-11 px-5">
          {STRINGS.common.search}
        </Button>
      </form>
      {attentionOnly || query ? (
        <p className="mb-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          {attentionOnly ? fmt(o.attentionOnly, { n: attention.length }) : null}
          <Link
            href="/platform#companies"
            className="inline-flex min-h-11 items-center font-medium text-primary"
          >
            {o.showAll}
          </Link>
        </p>
      ) : null}
      {shown.length === 0 ? <p className="mb-4 text-sm text-muted-foreground">{o.noMatch}</p> : null}
      <ul className="grid gap-4 lg:grid-cols-2">
        {shown.map((company) => (
          <li key={company.id}>
            <Link
              href={`/platform/companies/${company.id}`}
              className="group flex h-full flex-col gap-3 rounded-xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md"
            >
              <span className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Building2 aria-hidden className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{company.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[company.businessType, company.slug].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
                  {statuses[company.status as keyof typeof statuses] ?? company.status}
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </span>
              <span className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
                <Fact label={o.plan} value={company.subscription?.planName ?? o.noPlan} />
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
                  label={o.balance}
                  value={formatMoney(company.balanceMinor, company.subscription?.currency ?? 'AED')}
                />
                <Fact label={o.lastActivity} value={day(company.lastActivityAt) ?? o.never} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {pages > 1 ? (
        <nav aria-label={o.find} className="mt-5 flex items-center justify-between gap-3 text-sm">
          {page > 1 ? (
            <Link
              href={pageHref(page - 1)}
              className={buttonVariants({ variant: 'outline', className: 'h-11' })}
            >
              {o.previous}
            </Link>
          ) : (
            <span />
          )}
          <span className="text-muted-foreground">{fmt(o.pageOf, { page, pages })}</span>
          {page < pages ? (
            <Link
              href={pageHref(page + 1)}
              className={buttonVariants({ variant: 'outline', className: 'h-11' })}
            >
              {o.next}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
      <p className="mt-8 text-center text-xs text-muted-foreground">{text.cannotSee}</p>
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <span>
      <span className="block text-xs text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </span>
  );
}
