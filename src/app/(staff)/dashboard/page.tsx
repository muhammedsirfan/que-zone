import { Plus, ScanLine } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/app/page-header';
import { SearchButton } from '@/components/app/shell/search-button';
import { buttonVariants } from '@/components/ui/button';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { dashboardCounts } from '@/server/services/search';
import { getBusiness } from '@/server/services/tenancy';
import { listStages } from '@/server/services/workflow';
import { dashboardViews, greeting } from '@/shared/domain/dashboard';
import { toZonedInput } from '@/shared/domain/dates';
import { can, scopeOf } from '@/shared/permissions/can';
import { fmt } from '@/shared/strings/en';
import { FrontDesk } from './views/front-desk';
import { General } from './views/general';
import { Health } from './views/health';
import { MyJobs } from './views/my-jobs';
import { ShopFloor } from './views/shop-floor';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.dashboard.title };
}

/** One home page; the parts shown follow the person's permissions, never their role names (spec §5.3). */
export default async function DashboardPage() {
  const STRINGS = await getStrings();
  const text = STRINGS.dashboard;
  const { actor, member } = await requireSession();
  const views = dashboardViews(actor);
  const reads = !!scopeOf(actor, 'ticket.read') && !!actor.userId;
  const [counts, stages, business] = await Promise.all([
    reads && scopeOf(actor, 'dashboard.view') ? dashboardCounts(actor) : null,
    reads ? listStages(actor) : [],
    getBusiness(actor),
  ]);
  const timezone = business.timezone;
  const now = toZonedInput(new Date(), timezone);
  const today = now.slice(0, 10);
  const firstName = member.displayName.trim().split(/\s+/)[0] ?? member.displayName;
  const props = counts ? { actor, counts, stages, timezone, today } : null;

  const title = views.shopFloor
    ? text.shop.title
    : views.myJobs
      ? fmt(text.myJobs.title, { name: firstName })
      : fmt(text.greeting[greeting(Number(now.slice(11, 13)))], { name: firstName });
  const description = views.shopFloor
    ? text.shop.hint
    : views.myJobs
      ? text.myJobs.hint
      : views.frontDesk
        ? text.frontDesk.hint
        : counts
          ? fmt(text.summary, {
              open: String(counts.stages.reduce((sum, stage) => sum + stage.count, 0)),
              overdue: String(counts.overdue),
              hold: String(counts.onHold),
            })
          : undefined;

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={
          <>
            {reads ? (
              <Link
                href="/scan"
                className={buttonVariants({ variant: 'outline', className: 'h-11 gap-2 px-4' })}
              >
                <ScanLine aria-hidden className="size-4" />
                {STRINGS.nav.scan}
              </Link>
            ) : null}
            {can(actor, 'ticket.create') ? (
              <Link href="/tickets/new" className={buttonVariants({ className: 'h-11 gap-2 px-5' })}>
                <Plus aria-hidden className="size-4" />
                {STRINGS.nav.newTicket}
              </Link>
            ) : null}
          </>
        }
      />

      <div className="flex flex-col gap-6">
        {views.health ? <Health actor={actor} timezone={timezone} today={today} /> : null}
        {views.frontDesk && reads ? (
          <SearchButton variant="full" label={text.frontDesk.find} className="h-12 text-base shadow-card" />
        ) : null}
        {props ? (
          views.shopFloor ? (
            <ShopFloor {...props} />
          ) : views.frontDesk || views.myJobs ? (
            <>
              {views.frontDesk ? <FrontDesk {...props} /> : null}
              {views.myJobs ? <MyJobs {...props} /> : null}
            </>
          ) : (
            <General {...props} />
          )
        ) : null}
      </div>
    </>
  );
}
