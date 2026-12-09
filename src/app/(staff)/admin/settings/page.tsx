import { getCountries } from 'libphonenumber-js';
import type { Metadata } from 'next';
import { PageTitle } from '@/components/app/panel';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { getBranding, getSettings } from '@/server/services/tenancy';
import { getStrings } from '@/server/auth/words';
import { SettingsForm } from './settings-form';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.settings.title };
}

const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });

export default async function SettingsPage() {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  const settings = await orNotFound(getSettings(actor));
  const brand = await getBranding(actor.businessId);
  return (
    <>
      <PageTitle>{STRINGS.settings.title}</PageTitle>
      <SettingsForm
        settings={settings}
        logoUrl={brand.logoUrl}
        options={{
          // The saved value stays selectable even when the list spells it differently ("UTC").
          timezones: [...new Set([settings.timezone, ...Intl.supportedValuesOf('timeZone')])],
          currencies: [...new Set([settings.currency, ...Intl.supportedValuesOf('currency')])],
          countries: getCountries()
            .map((code) => ({ code: code as string, name: countryNames.of(code) ?? code }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        }}
      />
    </>
  );
}
