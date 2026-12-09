import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle } from '@/components/app/panel';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { STRINGS } from '@/shared/strings/en';
import { NewBusinessForm } from './new-business-form';

export const metadata: Metadata = { title: STRINGS.platform.newBusiness };

export default async function NewBusinessPage() {
  await requirePlatformAdmin();
  return (
    <div className="mx-auto max-w-2xl">
      <Link href="/platform" className="mb-2 inline-flex min-h-11 items-center gap-2 text-sm text-primary">
        <ArrowLeft aria-hidden className="size-4" />
        {STRINGS.platform.back}
      </Link>
      <PageTitle>{STRINGS.platform.newBusiness}</PageTitle>
      <NewBusinessForm />
    </div>
  );
}
