import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireSession } from '@/server/auth/actor';
import { getBusiness } from '@/server/services/tenancy';
import { listServiceTypes } from '@/server/services/tickets';
import { listTechnicians } from '@/server/services/users';
import { can } from '@/shared/permissions/can';
import { STRINGS } from '@/shared/strings/en';
import { IntakeForm } from './intake-form';

export const metadata: Metadata = { title: STRINGS.intake.title };

export default async function NewTicketPage() {
  const { actor } = await requireSession();
  if (!can(actor, 'ticket.create')) notFound();
  const business = await getBusiness(actor);
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{STRINGS.intake.title}</h1>
      <IntakeForm
        serviceTypes={await listServiceTypes(actor)}
        // Only people who may assign get the picker (PLAN Q30).
        technicians={can(actor, 'ticket.assign') ? await listTechnicians(actor) : []}
        photo={business.featureFlags.photoUpload ? business.settings.photo : null}
      />
    </>
  );
}
