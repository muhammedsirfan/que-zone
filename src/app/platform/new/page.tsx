import type { Metadata } from 'next';
import { PageHeader } from '@/components/app/page-header';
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
    <div className="mx-auto max-w-5xl">
      <PageHeader
        crumbs={[{ href: '/platform/companies', label: STRINGS.platform.nav.list }]}
        title={STRINGS.platform.newBusiness}
        description={STRINGS.platform.subtitle}
      />
      <NewBusinessForm types={types} plan={<PlanBandSelect id="planBand" plans={await listPlans()} />} />
    </div>
  );
}
