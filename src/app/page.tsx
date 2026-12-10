import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Landing } from '@/components/marketing/landing';
import { isSignedIn } from '@/server/auth/actor';
import { isPlatformAdminSignedIn } from '@/server/auth/platform';
import { listPlans } from '@/server/services/billing';
import { STRINGS } from '@/shared/strings/en';

export const metadata: Metadata = {
  title: { absolute: `${STRINGS.app.name} · ${STRINGS.app.description}` },
  description: STRINGS.landing.heroBody,
};

/** Signed-in people go to their own pages; everyone else sees the front page with the plans on sale. */
export default async function Home() {
  if (await isPlatformAdminSignedIn()) redirect('/platform');
  if (await isSignedIn()) redirect('/dashboard');
  const plans = (await listPlans())
    .filter((plan) => plan.isActive)
    .map((plan) => ({ ...plan, bands: plan.bands.filter((band) => band.isActive) }))
    .filter((plan) => plan.bands.length > 0);
  return <Landing plans={plans} />;
}
