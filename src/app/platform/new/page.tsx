import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/app/panel';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { listBusinessTypes } from '@/server/services/tenancy';
import { listPlans } from '@/server/services/billing';
import { PlanBandSelect } from '../plan-band-select';
import { STRINGS } from '@/shared/strings/en';
import { NewBusinessForm } from './new-business-form';

export const metadata: Metadata = { title: STRINGS.platform.newBusiness };

export default async function NewBusinessPage() {
  const { context } = await requirePlatformAdmin();
  const types = (await listBusinessTypes(context))
    .filter((type) => type.isActive)
    .map(({ id, name, description }) => ({ id, name, description }));
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/platform" className="mb-2 inline-flex min-h-11 items-center gap-2 text-sm text-primary">
        <ArrowLeft aria-hidden className="size-4" />
        {STRINGS.platform.back}
      </Link>
      <PageTitle>{STRINGS.platform.newBusiness}</PageTitle>
      <NewBusinessForm types={types} plan={<PlanBandSelect id="planBand" plans={await listPlans()} />} />
    </div>
  );
}
