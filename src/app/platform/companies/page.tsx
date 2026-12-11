import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AutoSubmitForm } from '@/components/app/auto-submit-form';
import { FormRow, NativeSelect } from '@/components/app/form';
import { PageHeader } from '@/components/app/page-header';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { listPlans } from '@/server/services/billing';
import { getOverview, type CompanyRow } from '@/server/services/platform';
import { formatMoney } from '@/shared/domain/money';
import { fmt, STRINGS } from '@/shared/strings/en';
import { cell, companyStatusLabel, formatDay, one, StateChip, Table } from '../parts';

export const metadata: Metadata = { title: STRINGS.platform.list.title };

const PAGE_SIZE = 20;
const SORTS = ['newest', 'name', 'activity', 'tickets'] as const;
type Sort = (typeof SORTS)[number];
const STATUSES = ['attention', 'active', 'trialing', 'past_due', 'suspended', 'none'] as const;

const sorters: Record<Sort, (a: CompanyRow, b: CompanyRow) => number> = {
  newest: (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  name: (a, b) => a.name.localeCompare(b.name),
  activity: (a, b) => (b.lastActivityAt?.getTime() ?? 0) - (a.lastActivityAt?.getTime() ?? 0),
  tickets: (a, b) => b.ticketsThisMonth - a.ticketsThisMonth,
};

/** Every company as one table (spec §5.4): find, filter, sort, 20 a page. */
export default async function CompaniesPage(props: PageProps<'/platform/companies'>) {
  const params = await props.searchParams;
  const { context } = await requirePlatformAdmin();
  const [{ companies }, allPlans] = await Promise.all([getOverview(context), listPlans()]);
  const text = STRINGS.platform.list;
  const o = STRINGS.platform.overview;

  const q = one(params.q).trim().slice(0, 100);
  const status = (STATUSES as readonly string[]).includes(one(params.status)) ? one(params.status) : '';
  const plan = one(params.plan);
  const type = one(params.type);
  const sort: Sort = (SORTS as readonly string[]).includes(one(params.sort))
    ? (one(params.sort) as Sort)
    : 'newest';

  // Every plan, even one no company is on yet, so the filter always shows the whole catalogue.
  const plans = [
    ...new Set([
      ...allPlans.map((p) => p.name),
      ...companies.flatMap((c) => (c.subscription ? [c.subscription.planName] : [])),
    ]),
  ];
  const types = [...new Set(companies.flatMap((c) => (c.businessType ? [c.businessType] : [])))].sort();
  const needle = q.toLowerCase();
  const matching = companies
    .filter((c) => !needle || c.name.toLowerCase().includes(needle) || c.slug.toLowerCase().includes(needle))
    .filter((c) =>
      !status
        ? true
        : status === 'attention'
          ? c.warnings.some((w) => w !== 'inactive')
          : c.status === status,
    )
    .filter((c) => !plan || c.subscription?.planName === plan)
    .filter((c) => !type || c.businessType === type)
    .sort(sorters[sort]);

  const pages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(one(params.page), 10) || 1));
  const shown = matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageHref = (n: number) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({
      q,
      status,
      plan,
      type,
      sort: sort === 'newest' ? '' : sort,
    })) {
      if (value) next.set(key, value);
    }
    if (n > 1) next.set('page', String(n));
    const search = next.toString();
    return `/platform/companies${search ? `?${search}` : ''}`;
  };
  const filtering = !!(q || status || plan || type);

  return (
    <>
      <PageHeader
        title={text.title}
        description={text.hint}
        actions={
          <Link href="/platform/new" className={buttonVariants({ className: 'h-11 gap-2 px-4' })}>
            <Plus aria-hidden className="size-4" />
            {STRINGS.platform.newBusiness}
          </Link>
        }
      />
      <AutoSubmitForm
        action="/platform/companies"
        className="mb-4 grid gap-3 rounded-2xl border bg-card p-4 shadow-card sm:grid-cols-2 lg:grid-cols-[minmax(12rem,2fr)_repeat(4,minmax(9.5rem,1fr))_auto] lg:items-end"
      >
        <FormRow id="company-q" label={o.find}>
          <Input
            id="company-q"
            name="q"
            type="search"
            defaultValue={q}
            placeholder={o.findHint}
            className="h-11"
          />
        </FormRow>
        <FormRow id="company-status" label={text.status}>
          <NativeSelect id="company-status" name="status" defaultValue={status}>
            <option value="">{text.anyStatus}</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s === 'attention' ? o.attention : companyStatusLabel(s)}
              </option>
            ))}
          </NativeSelect>
        </FormRow>
        <FormRow id="company-plan" label={text.plan}>
          <NativeSelect id="company-plan" name="plan" defaultValue={plan}>
            <option value="">{text.anyPlan}</option>
            {plans.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </NativeSelect>
        </FormRow>
        <FormRow id="company-type" label={text.type}>
          <NativeSelect id="company-type" name="type" defaultValue={type}>
            <option value="">{text.anyType}</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </NativeSelect>
        </FormRow>
        <FormRow id="company-sort" label={text.sort}>
          <NativeSelect id="company-sort" name="sort" defaultValue={sort}>
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {text.sorts[s]}
              </option>
            ))}
          </NativeSelect>
        </FormRow>
        <Button type="submit" className="h-11 px-5">
          {text.filter}
        </Button>
      </AutoSubmitForm>

      <p className="mb-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <span aria-live="polite">{fmt(text.count, { n: matching.length })}</span>
        {filtering ? (
          <Link
            href="/platform/companies"
            className="inline-flex min-h-11 items-center font-medium text-primary"
          >
            {text.clear}
          </Link>
        ) : null}
      </p>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          {o.noMatch}
        </p>
      ) : (
        <Table
          label={text.title}
          head={[
            text.company,
            text.type,
            text.plan,
            o.staff,
            o.openTickets,
            o.ticketsMonth,
            o.balance,
            o.lastActivity,
          ]}
        >
          {shown.map((company) => (
            <tr key={company.id} className="transition-colors hover:bg-muted/40">
              <td className={cell}>
                <Link href={`/platform/companies/${company.id}`} className="font-medium hover:underline">
                  {company.name}
                </Link>
                <span className="block text-xs text-muted-foreground">{company.slug}</span>
              </td>
              <td className={`${cell} text-muted-foreground`}>{company.businessType ?? '–'}</td>
              <td className={cell}>
                <span className="flex flex-col gap-1">
                  {company.subscription ? <span>{company.subscription.planName}</span> : null}
                  <StateChip status={company.status} label={companyStatusLabel(company.status)} />
                </span>
              </td>
              <td className={`${cell} tabular-nums`}>
                {company.staffLimit === null
                  ? fmt(o.staffNoLimit, { count: company.staffCount })
                  : fmt(o.staffOf, { count: company.staffCount, limit: company.staffLimit })}
              </td>
              <td className={`${cell} tabular-nums`}>{company.openTickets}</td>
              <td className={`${cell} tabular-nums`}>{company.ticketsThisMonth}</td>
              <td className={`${cell} tabular-nums`}>
                {company.voiceFeature ? (
                  formatMoney(company.balanceMinor, company.subscription?.currency ?? 'AED')
                ) : (
                  <span className="text-xs text-muted-foreground">{o.noVoice}</span>
                )}
              </td>
              <td className={`${cell} text-muted-foreground`}>
                {formatDay(company.lastActivityAt) ?? o.never}
              </td>
            </tr>
          ))}
        </Table>
      )}

      {pages > 1 ? (
        <nav aria-label={text.title} className="mt-5 flex items-center justify-between gap-3 text-sm">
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
      <p className="mt-8 text-center text-xs text-muted-foreground">{STRINGS.platform.cannotSee}</p>
    </>
  );
}
