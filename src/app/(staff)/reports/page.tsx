import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { BarList, ColumnChart } from '@/components/app/charts';
import { FormRow } from '@/components/app/form';
import { PageTitle, Panel } from '@/components/app/panel';
import { buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { getReport } from '@/server/services/reports';
import { formatDate } from '@/shared/domain/dates';
import { formatMoney } from '@/shared/domain/money';
import { can } from '@/shared/permissions/can';
import { fmt } from '@/shared/strings/en';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.reports.title };
}

const monthLabel = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const dayLabel = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Company reports (spec §8 Reports). */
export default async function ReportsPage({ searchParams }: PageProps<'/reports'>) {
  const STRINGS = await getStrings();
  const t = STRINGS.reports;
  const { actor } = await requireSession();
  if (!can(actor, 'report.read')) notFound();
  const params = await searchParams;
  const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const report = await getReport(actor, { from: one(params.from), to: one(params.to) });
  const { totals, range } = report;
  const money = (minor: number) => formatMoney(minor, report.currency);
  const period = (start: string) =>
    report.trend.unit === 'month'
      ? monthLabel.format(new Date(`${start}T00:00:00Z`))
      : dayLabel.format(new Date(`${start}T00:00:00Z`));
  const download = (format: 'csv' | 'pdf') =>
    `/reports/download?format=${format}&from=${range.from}&to=${range.to}`;

  return (
    <>
      <PageTitle>{t.title}</PageTitle>
      <div className="flex max-w-5xl flex-col gap-5">
        <Panel>
          <form method="get" className="flex flex-wrap items-end gap-3">
            <FormRow id="report-from" label={t.from}>
              <Input id="report-from" name="from" type="date" defaultValue={range.from} className="w-44" />
            </FormRow>
            <FormRow id="report-to" label={t.to}>
              <Input id="report-to" name="to" type="date" defaultValue={range.to} className="w-44" />
            </FormRow>
            <button type="submit" className={buttonVariants({ className: 'h-11 px-4' })}>
              {t.show}
            </button>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              {report.canExport ? (
                <>
                  <span className="text-sm text-muted-foreground">{t.export}</span>
                  <a
                    href={download('csv')}
                    className={buttonVariants({ variant: 'outline', className: 'h-11' })}
                  >
                    {t.csv}
                  </a>
                  <a
                    href={download('pdf')}
                    className={buttonVariants({ variant: 'outline', className: 'h-11' })}
                  >
                    {t.pdf}
                  </a>
                </>
              ) : can(actor, 'report.export') ? (
                <span className="text-sm text-muted-foreground">{t.exportLocked}</span>
              ) : null}
            </div>
          </form>
          <p className="mt-3 text-sm text-muted-foreground">
            {fmt(t.rangeLine, { from: formatDate(range.from), to: formatDate(range.to) })}
          </p>
        </Panel>

        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Tile label={t.received} value={String(totals.received)} />
          <Tile label={t.finished} value={String(totals.finished)} />
          <Tile label={t.openNow} value={String(totals.openNow)} />
          <Tile label={t.overdueNow} value={String(totals.overdueNow)} />
          <Tile label={t.revenue} value={money(totals.revenueMinor)} hint={t.revenueHint} />
          <Tile
            label={t.turnaround}
            value={
              totals.turnaroundMedianDays === null
                ? t.noValue
                : fmt(t.turnaroundValue, { median: totals.turnaroundMedianDays })
            }
            hint={
              totals.turnaroundAverageDays === null
                ? undefined
                : fmt(t.turnaroundHint, { average: totals.turnaroundAverageDays })
            }
          />
          <Tile
            label={t.repeat}
            value={
              totals.repeatCustomerPercent === null
                ? t.noValue
                : fmt(t.repeatValue, { percent: totals.repeatCustomerPercent })
            }
            hint={fmt(t.repeatHint, { count: totals.customers })}
          />
        </ul>

        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title={t.trend}>
            <p className="mb-3 text-sm text-muted-foreground">{t.trendHint[report.trend.unit]}</p>
            <ColumnChart
              label={t.trend}
              periods={report.trend.points.map((p) => period(p.start))}
              series={[
                {
                  label: t.receivedSeries,
                  color: 'var(--series-1)',
                  values: report.trend.points.map((p) => p.received),
                },
                {
                  label: t.finishedSeries,
                  color: 'var(--series-2)',
                  values: report.trend.points.map((p) => p.finished),
                },
              ]}
              tableLabels={{ period: t.period, show: t.showTable }}
            />
          </Panel>
          <Panel title={t.byStep}>
            {report.byStep.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.nothing}</p>
            ) : (
              <BarList
                label={t.byStep}
                rows={report.byStep.map((s) => ({ label: s.name, value: s.count }))}
              />
            )}
          </Panel>
        </div>

        <Panel title={t.workload}>
          {report.workload.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t.nothing}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">{t.person}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t.open}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t.receivedSeries}</th>
                    <th className="py-2 text-right font-medium">{t.finishedSeries}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {report.workload.map((row) => (
                    <tr key={row.name ?? ''}>
                      <td className="py-2 pr-3">{row.name ?? t.unassigned}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{row.open}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{row.received}</td>
                      <td className="py-2 text-right tabular-nums">{row.finished}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {report.voice ? (
          <Panel title={t.voice}>
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Tile label={t.calls} value={String(report.voice.calls)} />
              <Tile label={t.minutes} value={String(report.voice.minutes)} />
              <Tile label={t.voiceCost} value={money(report.voice.costMinor)} />
              <Tile label={t.balance} value={money(report.voice.balanceMinor)} />
            </ul>
          </Panel>
        ) : null}
      </div>
    </>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <li className="rounded-lg border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </li>
  );
}
