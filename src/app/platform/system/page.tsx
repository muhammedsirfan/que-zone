import { Database, Globe, Mail, MailWarning, Package } from 'lucide-react';
import type { Metadata } from 'next';
import { PageHeader } from '@/components/app/page-header';
import { StatusChip } from '@/components/app/status-chip';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { getSystemStatus } from '@/server/services/platform';
import { formatDateTime } from '../parts';
import { fmt, STRINGS } from '@/shared/strings/en';

export const metadata: Metadata = { title: STRINGS.platform.systemPage.title };

/** Read-only setup of the platform (spec §5.4). Shows whether things are set, never their secrets. */
export default async function PlatformSystemPage() {
  const { context } = await requirePlatformAdmin();
  const status = await getSystemStatus(context);
  const text = STRINGS.platform.systemPage;
  const rows = [
    {
      icon: Mail,
      label: text.email,
      value:
        status.email === 'smtp' ? text.emailSmtp : status.email === 'refused' ? text.emailRefused : text.emailLog,
      tone:
        status.email === 'smtp'
          ? ('success' as const)
          : status.email === 'refused'
            ? ('danger' as const)
            : ('warning' as const),
    },
    {
      icon: MailWarning,
      label: text.failedEmails,
      value:
        status.failedEmails.count === 0
          ? text.failedNone
          : fmt(text.failedSome, {
              count: status.failedEmails.count,
              at: status.failedEmails.lastAt ? formatDateTime(status.failedEmails.lastAt) : '',
            }),
      tone: status.failedEmails.count === 0 ? ('success' as const) : ('danger' as const),
    },
    { icon: Globe, label: text.address, value: status.appBaseUrl, hint: text.addressHint },
    {
      icon: Database,
      label: text.database,
      value: status.database ? text.reachable : text.unreachable,
      tone: status.database ? ('success' as const) : ('danger' as const),
    },
    { icon: Package, label: text.version, value: status.version },
    { icon: Package, label: text.runtime, value: `Node.js ${status.nodeVersion}` },
  ];

  return (
    <>
      <PageHeader title={text.title} description={text.hint} />
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card shadow-card">
        {rows.map((row) => (
          <li key={row.label} className="flex flex-wrap items-start gap-3 px-5 py-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <row.icon aria-hidden className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-muted-foreground">{row.label}</p>
              <p className="mt-0.5 font-medium break-all">
                {row.tone ? <StatusChip tone={row.tone}>{row.value}</StatusChip> : row.value}
              </p>
              {row.hint ? <p className="mt-1 text-xs text-muted-foreground">{row.hint}</p> : null}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
