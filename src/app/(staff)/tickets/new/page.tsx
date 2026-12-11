import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RequiredHint } from '@/components/app/form';
import { PageTitle } from '@/components/app/panel';
import { requireSession } from '@/server/auth/actor';
import { getBusiness } from '@/server/services/tenancy';
import { listFields } from '@/server/services/fields';
import { listServiceTypes } from '@/server/services/tickets';
import { listTechnicians } from '@/server/services/users';
import { can } from '@/shared/permissions/can';
import { toZonedInput } from '@/shared/domain/dates';
import { phoneCountries } from '@/shared/domain/phone';
import { getStrings } from '@/server/auth/words';
import { IntakeForm } from './intake-form';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.intake.title };
}

export default async function NewTicketPage() {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  if (!can(actor, 'ticket.create')) notFound();
  const business = await getBusiness(actor);
  const serviceTypes = await listServiceTypes(actor);
  const fields = Object.fromEntries(
    await Promise.all(serviceTypes.map(async (type) => [type.id, await listFields(actor, type.id)] as const)),
  );
  return (
    <>
      <PageTitle>{STRINGS.intake.title}</PageTitle>
      <RequiredHint />
      <IntakeForm
        serviceTypes={serviceTypes}
        fields={fields}
        // Only people who may assign get the picker (PLAN Q30).
        technicians={can(actor, 'ticket.assign') ? await listTechnicians(actor) : []}
        photo={business.featureFlags.photoUpload ? business.settings.photo : null}
        phone={{ countries: phoneCountries(), defaultCountry: business.defaultCountry }}
        // The earliest promised date the server accepts: today where the business is.
        today={toZonedInput(new Date(), business.timezone).slice(0, 10)}
      />
    </>
  );
}
