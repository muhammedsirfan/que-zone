import type { Metadata } from 'next';
import { PageTitle } from '@/components/app/panel';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { getSettings } from '@/server/services/tenancy';
import { STRINGS } from '@/shared/strings/en';
import { SettingsForm } from './settings-form';

export const metadata: Metadata = { title: STRINGS.settings.title };

export default async function SettingsPage() {
  const { actor } = await requireSession();
  const settings = await orNotFound(getSettings(actor));
  return (
    <>
      <PageTitle>{STRINGS.settings.title}</PageTitle>
      <SettingsForm settings={settings} />
    </>
  );
}
