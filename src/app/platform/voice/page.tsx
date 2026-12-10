import { Headset } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { EmptyState } from '@/components/app/empty-state';
import { PageHeader } from '@/components/app/page-header';
import { StatusChip } from '@/components/app/status-chip';
import { buttonVariants } from '@/components/ui/button';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { getVoiceSummary } from '@/server/services/platform';
import { formatMoney } from '@/shared/domain/money';
import { STRINGS } from '@/shared/strings/en';
import { cell, Table } from '../parts';

export const metadata: Metadata = { title: STRINGS.platform.voicePage.title };

/** Each voice company's balance and this month's calls; low balances first (spec §5.4). */
export default async function PlatformVoicePage() {
  const { context } = await requirePlatformAdmin();
  const rows = await getVoiceSummary(context);
  const text = STRINGS.platform.voicePage;
  const company = STRINGS.platform.company;
  const sorted = [...rows].sort(
    (a, b) => Number(b.blocked) - Number(a.blocked) || Number(b.low) - Number(a.low) || b.calls - a.calls,
  );

  return (
    <>
      <PageHeader title={text.title} description={text.hint} />
      {sorted.length === 0 ? (
        <EmptyState icon={Headset} message={text.none} />
      ) : (
        <Table
          label={text.title}
          head={[
            STRINGS.platform.list.company,
            STRINGS.platform.overview.balance,
            text.calls,
            text.minutes,
            text.cost,
            text.mode,
            STRINGS.billing.status,
            '',
          ]}
        >
          {sorted.map((row) => {
            const currency = row.company.subscription?.currency ?? 'AED';
            return (
              <tr key={row.company.id}>
                <td className={cell}>
                  <Link
                    href={`/platform/companies/${row.company.id}?tab=voice`}
                    className="font-medium hover:underline"
                  >
                    {row.company.name}
                  </Link>
                </td>
                <td className={`${cell} tabular-nums`}>{formatMoney(row.company.balanceMinor, currency)}</td>
                <td className={`${cell} tabular-nums`}>{row.calls}</td>
                <td className={`${cell} tabular-nums`}>{row.minutes}</td>
                <td className={`${cell} tabular-nums`}>{formatMoney(row.costMinor, currency)}</td>
                <td className={`${cell} text-muted-foreground`}>
                  {company.modes[row.company.subscription?.voiceBillingMode as keyof typeof company.modes] ??
                    '–'}
                </td>
                <td className={cell}>
                  {row.blocked ? (
                    <StatusChip tone="danger">{text.paused}</StatusChip>
                  ) : row.low ? (
                    <StatusChip tone="warning">{text.low}</StatusChip>
                  ) : (
                    <StatusChip tone="success">{text.ok}</StatusChip>
                  )}
                </td>
                <td className={`${cell} text-right`}>
                  <Link
                    href={`/platform/companies/${row.company.id}?tab=voice`}
                    aria-label={`${STRINGS.platform.dashboard.topUp}: ${row.company.name}`}
                    className={buttonVariants({ variant: 'outline', className: 'h-11' })}
                  >
                    {STRINGS.platform.dashboard.topUp}
                  </Link>
                </td>
              </tr>
            );
          })}
        </Table>
      )}
    </>
  );
}
