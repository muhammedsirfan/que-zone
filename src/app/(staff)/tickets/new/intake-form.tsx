'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { CheckboxRow, describedBy, ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { CustomFieldInputs } from '@/components/app/custom-fields';
import { Step } from '@/components/app/step';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PREFERRED_LANGUAGES, TICKET_PRIORITIES } from '@/shared/domain/enums';
import { buildValuesSchema, type FieldDefinition } from '@/shared/schemas/fields';
import { IntakeSchema, type IntakeData, type IntakeInput } from '@/shared/schemas/tickets';
import { useStrings } from '@/components/app/vocabulary';
import { uploadPhotos } from '../upload-photos';
import { createTicketAction, lookupCustomerAction } from './actions';

interface Found {
  id: string;
  fullName: string;
  tickets: { id: string; label: string }[];
}

export function IntakeForm({
  serviceTypes,
  fields,
  technicians,
  photo,
}: {
  serviceTypes: { id: string; name: string; itemIdentifierLabel: string }[];
  /** The custom fields to ask for, per service type id. */
  fields: Record<string, FieldDefinition[]>;
  technicians: { userId: string; displayName: string }[];
  photo: { maxLongEdgePx: number } | null;
}) {
  const STRINGS = useStrings();
  const router = useRouter();
  const [found, setFound] = useState<Found | null>(null);
  const [finding, setFinding] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState<'idle' | 'uploading' | 'done'>('idle');
  const [error, setError] = useState<string>();
  const form = useForm<IntakeInput, unknown, IntakeData>({
    resolver: zodResolver(IntakeSchema),
    defaultValues: {
      // With one kind of service there is nothing to ask; with several, nothing is assumed.
      serviceTypeId: serviceTypes.length === 1 ? serviceTypes[0]!.id : '',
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
  const definitions = fields[serviceTypeId] ?? [];
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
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
    // Values typed for another service type are left out: only this type's fields are sent.
    const typed = (data.customFields ?? {}) as Record<string, unknown>;
    const given = Object.fromEntries(definitions.map((d) => [d.key, typed[d.key]]));
    const checked = buildValuesSchema(definitions).safeParse(given);
    if (!checked.success) {
      setFieldErrors(Object.fromEntries(checked.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setFieldErrors({});
    const result = await createTicketAction({ ...data, customFields: checked.data });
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
    <form
      onSubmit={submit}
      noValidate
      className="grid items-start gap-5 lg:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)]"
    >
      <Step n={1} title={STRINGS.intake.customerStep} className="lg:col-start-1">
        {found ? (
          <div className="rounded-xl border bg-muted/40 p-4">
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
            <details open={errors.email ? true : undefined}>
              <summary className="min-h-11 content-center text-sm font-medium text-primary">
                {STRINGS.intake.moreCustomer}
              </summary>
              <div className="flex flex-col gap-4 pb-2">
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
              </div>
            </details>
            <CheckboxRow label={STRINGS.customers.consent} {...register('recordingConsent')} />
          </>
        )}
      </Step>

      <Step n={2} title={STRINGS.intake.itemStep} className="lg:col-start-2 lg:row-span-3 lg:row-start-1">
        {serviceTypes.length > 1 ? (
          <fieldset aria-describedby={errors.serviceTypeId ? 'serviceTypeId-error' : undefined}>
            <legend className="mb-2 text-sm font-medium">{STRINGS.tickets.serviceType}</legend>
            <div className="grid grid-cols-2 gap-2">
              {serviceTypes.map((type) => (
                <label
                  key={type.id}
                  className="flex min-h-11 items-center gap-3 rounded-lg border border-input px-3 py-2 has-checked:border-primary has-checked:bg-secondary"
                >
                  <input
                    type="radio"
                    value={type.id}
                    className="size-4 accent-primary"
                    {...register('serviceTypeId')}
                  />
                  {type.name}
                </label>
              ))}
            </div>
            {errors.serviceTypeId?.message ? (
              <p id="serviceTypeId-error" role="alert" className="mt-1 text-sm text-destructive">
                {errors.serviceTypeId.message}
              </p>
            ) : null}
          </fieldset>
        ) : null}
        <div className="grid gap-4 md:grid-cols-3">
          <FormRow id="itemType" label={STRINGS.tickets.itemType} error={errors.itemType?.message}>
            <Input
              className="h-11"
              {...describedBy('itemType', errors.itemType?.message)}
              {...register('itemType')}
            />
          </FormRow>
          <FormRow id="itemBrand" label={STRINGS.tickets.brand}>
            <Input id="itemBrand" className="h-11" {...register('itemBrand')} />
          </FormRow>
          <FormRow id="itemModel" label={STRINGS.tickets.model}>
            <Input id="itemModel" className="h-11" {...register('itemModel')} />
          </FormRow>
        </div>
        <CustomFieldInputs definitions={definitions} register={register} errors={fieldErrors} />
        {identifierLabel ? (
          <FormRow id="itemIdentifier" label={identifierLabel}>
            <Input id="itemIdentifier" className="h-11" {...register('itemIdentifier')} />
          </FormRow>
        ) : null}
        <div className="grid gap-4 md:grid-cols-2">
          <FormRow id="itemConditionNotes" label={STRINGS.tickets.condition}>
            <Textarea id="itemConditionNotes" className="min-h-28" {...register('itemConditionNotes')} />
          </FormRow>
          <FormRow
            id="problemDescription"
            label={STRINGS.tickets.problem}
            error={errors.problemDescription?.message}
          >
            <Textarea
              className="min-h-28"
              {...describedBy('problemDescription', errors.problemDescription?.message)}
              {...register('problemDescription')}
            />
          </FormRow>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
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
        </div>
      </Step>

      {photo ? (
        <Step n={3} title={STRINGS.intake.photoStep} className="lg:col-start-1">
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

      <div className="flex flex-col gap-3 lg:col-start-1">
        <ErrorText message={error} />
        <Button type="submit" className="h-12 text-base shadow-md" disabled={busy}>
          {status === 'uploading'
            ? STRINGS.intake.uploading
            : busy
              ? STRINGS.intake.submitting
              : STRINGS.intake.submit}
        </Button>
      </div>
    </form>
  );
}
