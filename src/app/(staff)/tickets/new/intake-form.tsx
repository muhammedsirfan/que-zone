'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { CheckboxRow, describedBy, ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { Step } from '@/components/app/step';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PREFERRED_LANGUAGES, TICKET_PRIORITIES } from '@/shared/domain/enums';
import { IntakeSchema, type IntakeData, type IntakeInput } from '@/shared/schemas/tickets';
import { STRINGS } from '@/shared/strings/en';
import { uploadPhotos } from '../upload-photos';
import { createTicketAction, lookupCustomerAction } from './actions';

interface Found {
  id: string;
  fullName: string;
  tickets: { id: string; label: string }[];
}

export function IntakeForm({
  serviceTypes,
  technicians,
  photo,
}: {
  serviceTypes: { id: string; name: string; itemIdentifierLabel: string }[];
  technicians: { userId: string; displayName: string }[];
  photo: { maxLongEdgePx: number } | null;
}) {
  const router = useRouter();
  const [found, setFound] = useState<Found | null>(null);
  const [finding, setFinding] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<'idle' | 'uploading' | 'done'>('idle');
  const [error, setError] = useState<string>();
  const form = useForm<IntakeInput, unknown, IntakeData>({
    resolver: zodResolver(IntakeSchema),
    defaultValues: {
      serviceTypeId: serviceTypes[0]?.id ?? '',
      priority: 'normal',
      preferredLanguage: 'en',
      recordingConsent: false,
      itemType: '',
      problemDescription: '',
    },
  });
  const { register, handleSubmit, setValue, getValues, formState } = form;
  const errors = formState.errors;
  const serviceTypeId = useWatch({ control: form.control, name: 'serviceTypeId' });
  const identifierLabel = serviceTypes.find((t) => t.id === serviceTypeId)?.itemIdentifierLabel;
  const busy = formState.isSubmitting || status !== 'idle';

  async function find() {
    const phone = String(getValues('phone') ?? '').trim();
    if (!phone) return;
    setFinding(true);
    setError(undefined);
    const result = await lookupCustomerAction(phone);
    setFinding(false);
    if (!result.ok) return setError(result.error.message);
    setFound(result.data);
    setValue('customerId', result.data?.id ?? '');
  }

  function changeCustomer() {
    setFound(null);
    setValue('customerId', '');
    setValue('phone', '');
  }

  const submit = handleSubmit(async (data) => {
    setError(undefined);
    const result = await createTicketAction(data);
    if (!result.ok) return setError(result.error.message);
    let failed: string | undefined;
    if (photo && files.length > 0) {
      setStatus('uploading');
      failed = await uploadPhotos(result.data.id, files, photo.maxLongEdgePx);
    }
    setStatus('done');
    router.push(`/tickets/${result.data.id}${failed ? '?photos=failed' : ''}`);
  });

  return (
    <form onSubmit={submit} noValidate className="flex max-w-2xl flex-col gap-4">
      <Step n={1} title={STRINGS.intake.customerStep}>
        {found ? (
          <div className="rounded-xl border p-3">
            <p className="text-sm text-muted-foreground">{STRINGS.intake.existing}</p>
            <p className="font-semibold">{found.fullName}</p>
            {found.tickets.length > 0 ? (
              <div className="mt-2 text-sm">
                <p className="text-muted-foreground">{STRINGS.intake.earlierTickets}</p>
                <ul>
                  {found.tickets.map((t) => (
                    <li key={t.id}>
                      <Link href={`/tickets/${t.id}`} className="underline">
                        {t.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <Button type="button" variant="outline" className="mt-3 h-11" onClick={changeCustomer}>
              {STRINGS.intake.change}
            </Button>
          </div>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{STRINGS.intake.findHint}</p>
            <FormRow id="phone" label={STRINGS.intake.phoneLookup} error={errors.phone?.message}>
              <div className="flex gap-2">
                <Input
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  className="h-11"
                  {...describedBy('phone', errors.phone?.message)}
                  {...register('phone')}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    void find();
                  }}
                />
                <Button type="button" variant="outline" className="h-11" disabled={finding} onClick={find}>
                  {finding ? STRINGS.intake.finding : STRINGS.intake.find}
                </Button>
              </div>
            </FormRow>
            <FormRow id="fullName" label={STRINGS.customers.fullName} error={errors.fullName?.message}>
              <Input
                autoComplete="off"
                className="h-11"
                {...describedBy('fullName', errors.fullName?.message)}
                {...register('fullName')}
              />
            </FormRow>
            <FormRow id="email" label={STRINGS.customers.email} error={errors.email?.message}>
              <Input
                type="email"
                autoComplete="off"
                className="h-11"
                {...describedBy('email', errors.email?.message)}
                {...register('email')}
              />
            </FormRow>
            <FormRow id="preferredLanguage" label={STRINGS.customers.language}>
              <NativeSelect id="preferredLanguage" {...register('preferredLanguage')}>
                {PREFERRED_LANGUAGES.map((language) => (
                  <option key={language} value={language}>
                    {STRINGS.language[language]}
                  </option>
                ))}
              </NativeSelect>
            </FormRow>
            <CheckboxRow label={STRINGS.customers.consent} {...register('recordingConsent')} />
          </>
        )}
      </Step>

      <Step n={2} title={STRINGS.intake.itemStep}>
        <FormRow id="serviceTypeId" label={STRINGS.tickets.serviceType} error={errors.serviceTypeId?.message}>
          <NativeSelect
            {...describedBy('serviceTypeId', errors.serviceTypeId?.message)}
            {...register('serviceTypeId')}
          >
            {serviceTypes.map((type) => (
              <option key={type.id} value={type.id}>
                {type.name}
              </option>
            ))}
          </NativeSelect>
        </FormRow>
        <FormRow id="itemType" label={STRINGS.tickets.itemType} error={errors.itemType?.message}>
          <Input
            className="h-11"
            {...describedBy('itemType', errors.itemType?.message)}
            {...register('itemType')}
          />
        </FormRow>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormRow id="itemBrand" label={STRINGS.tickets.brand}>
            <Input id="itemBrand" className="h-11" {...register('itemBrand')} />
          </FormRow>
          <FormRow id="itemModel" label={STRINGS.tickets.model}>
            <Input id="itemModel" className="h-11" {...register('itemModel')} />
          </FormRow>
        </div>
        {identifierLabel ? (
          <FormRow id="itemIdentifier" label={identifierLabel}>
            <Input id="itemIdentifier" className="h-11" {...register('itemIdentifier')} />
          </FormRow>
        ) : null}
        <FormRow id="itemConditionNotes" label={STRINGS.tickets.condition}>
          <Textarea id="itemConditionNotes" {...register('itemConditionNotes')} />
        </FormRow>
        <FormRow
          id="problemDescription"
          label={STRINGS.tickets.problem}
          error={errors.problemDescription?.message}
        >
          <Textarea
            {...describedBy('problemDescription', errors.problemDescription?.message)}
            {...register('problemDescription')}
          />
        </FormRow>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormRow id="priority" label={STRINGS.tickets.priority}>
            <NativeSelect id="priority" {...register('priority')}>
              {TICKET_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {STRINGS.priority[priority]}
                </option>
              ))}
            </NativeSelect>
          </FormRow>
          <FormRow id="expectedDate" label={STRINGS.tickets.expected} error={errors.expectedDate?.message}>
            <Input
              type="date"
              className="h-11"
              {...describedBy('expectedDate', errors.expectedDate?.message)}
              {...register('expectedDate')}
            />
          </FormRow>
        </div>
        {technicians.length > 0 ? (
          <FormRow id="assignedTechnicianId" label={STRINGS.tickets.technician}>
            <NativeSelect id="assignedTechnicianId" {...register('assignedTechnicianId')}>
              <option value="">{STRINGS.tickets.unassigned}</option>
              {technicians.map((technician) => (
                <option key={technician.userId} value={technician.userId}>
                  {technician.displayName}
                </option>
              ))}
            </NativeSelect>
          </FormRow>
        ) : null}
      </Step>

      {photo ? (
        <Step n={3} title={STRINGS.intake.photoStep}>
          <FormRow id="photos" label={STRINGS.intake.photos}>
            <Input
              id="photos"
              type="file"
              accept="image/*"
              multiple
              className="h-11 py-2"
              onChange={(event) => setFiles([...(event.target.files ?? [])])}
            />
          </FormRow>
        </Step>
      ) : null}

      <ErrorText message={error} />
      <Button type="submit" className="h-12 text-base" disabled={busy}>
        {status === 'uploading'
          ? STRINGS.intake.uploading
          : busy
            ? STRINGS.intake.submitting
            : STRINGS.intake.submit}
      </Button>
    </form>
  );
}
