import { Building2, Plus } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/app/panel';
import { buttonVariants } from '@/components/ui/button';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { listBusinesses } from '@/server/services/tenancy';
import { formatDate } from '@/shared/domain/dates';
import { STRINGS } from '@/shared/strings/en';

export const metadata: Metadata = { title: STRINGS.platform.title };

export default async function PlatformPage() {
  const { context } = await requirePlatformAdmin();
  const list = await listBusinesses(context);
  const text = STRINGS.platform;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <PageTitle>{text.businesses}</PageTitle>
          <p className="-mt-3 mb-5 text-sm text-muted-foreground">{text.subtitle}</p>
        </div>
        <Link href="/platform/new" className={buttonVariants({ className: 'h-11 gap-2 px-4' })}>
          <Plus aria-hidden className="size-4" />
          {text.newBusiness}
        </Link>
      </div>
      {list.length === 0 ? (
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">{text.none}</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {list.map((business) => (
            <li key={business.id} className="rounded-xl border bg-card p-5 shadow-sm">
              <p className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Building2 aria-hidden className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{business.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{business.slug}</span>
                </span>
              </p>
              <dl className="mt-4 grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm">
                <dt className="text-muted-foreground">{text.admin}</dt>
                <dd className="min-w-0 truncate">
                  {business.adminName}
                  <span className="block truncate text-muted-foreground">{business.adminEmail}</span>
                </dd>
                <dt className="text-muted-foreground">{text.staff}</dt>
                <dd>{business.staffCount}</dd>
                <dt className="text-muted-foreground">{text.created}</dt>
                <dd>{formatDate(business.createdAt.toISOString().slice(0, 10))}</dd>
              </dl>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-8 text-center text-xs text-muted-foreground">{text.cannotSee}</p>
    </>
  );
}
