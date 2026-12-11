'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import {
  CheckboxRow,
  describedBy,
  ErrorText,
  FormRow,
  NativeSelect,
  RequiredMark,
} from '@/components/app/form';
import { CustomFieldInputs } from '@/components/app/custom-fields';
import { ItemFields } from '@/components/app/item-fields';
import { SignaturePad } from '@/components/app/signature-pad';
import { Step } from '@/components/app/step';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/app/phone-input';
import type { PhoneCountry } from '@/shared/domain/phone';
import { Textarea } from '@/components/ui/textarea';
import { PREFERRED_LANGUAGES, TICKET_PRIORITIES } from '@/shared/domain/enums';
import { buildValuesSchema, type FieldDefinition } from '@/shared/schemas/fields';
import { IntakeSchema, MAX_ITEMS, type IntakeData, type IntakeInput } from '@/shared/schemas/tickets';
import { fmt } from '@/shared/strings/en';
import { useStrings } from '@/components/app/vocabulary';
import { uploadPhotos, uploadSignature } from '../upload-photos';
import { createTicketAction, lookupCustomerAction } from './actions';

const EMPTY_ITEM = { itemType: '', accessories: [] };

/**
 * Enter moves to the next field instead of sending the form, so reception can type a whole intake
 * without the mouse. Text areas, buttons and fields that handle Enter themselves are left alone.
 */
function nextFieldOnEnter(event: React.KeyboardEvent<HTMLFormElement>) {
  const target = event.target as HTMLElement;
  if (event.key !== 'Enter' || event.defaultPrevented || !(target instanceof HTMLInputElement)) return;
  if (['checkbox', 'radio', 'file', 'submit', 'button'].includes(target.type)) return;
  event.preventDefault();
  const fields = [...event.currentTarget.querySelectorAll<HTMLElement>('input, select, textarea')].filter(
    (element) => !element.hasAttribute('disabled') && element.offsetParent !== null,
  );
  fields[fields.indexOf(target) + 1]?.focus();
}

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
  phone,
  today,
}: {
  /** Today in the business's time zone (YYYY-MM-DD): the earliest expected date. */
  today: string;
  phone: { countries: PhoneCountry[]; defaultCountry: string };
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
  const [signature, setSignature] = useState<Blob | null>(null);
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
      items: [EMPTY_ITEM],
    },
  });
  const items = useFieldArray({ control: form.control, name: 'items' });
  const { register, handleSubmit, setValue, getValues, formState } = form;
  const errors = formState.errors;
  const serviceTypeId = useWatch({ control: form.control, name: 'serviceTypeId' });
  const identifierLabel = serviceTypes.find((t) => t.id === serviceTypeId)?.itemIdentifierLabel;
  const definitions = fields[serviceTypeId] ?? [];
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const busy = formState.isSubmitting || status !== 'idle';
  // After a try, say how many fields still need fixing, next to the button (the first one gets focus).
  const countErrors = (node: unknown): number =>
    !node || typeof node !== 'object'
      ? 0
      : 'type' in node || 'message' in node
        ? 1
        : Object.entries(node).reduce<number>(
            (sum, [key, child]) => (key === 'ref' ? sum : sum + countErrors(child)),
            0,
          );
  const problems = formState.submitCount > 0 ? countErrors(errors) + Object.keys(fieldErrors).length : 0;

  /**
   * Checks only the server can make (a date in the past, a phone number for the wrong country) come back
   * with the path of each field. Each is shown on its field; one without a field on screen is said in words.
   */
  function showServerErrors(failure: { message: string; issues?: { path: string; message: string }[] }) {
    const issues = failure.issues ?? [];
    if (issues.length === 0) return setError(failure.message);
    const onScreen = (path: string) =>
      /^(phone|fullName|email|expectedDate)$|^items\.\d+\.(itemType|problem)$/.test(path) ||
      (path === 'serviceTypeId' && serviceTypes.length > 1);
    const custom: Record<string, string> = {};
    const elsewhere: string[] = [];
    let first = true;
    for (const issue of issues) {
      if (issue.path.startsWith('customFields.')) {
        custom[issue.path.slice('customFields.'.length)] = issue.message;
      } else if (onScreen(issue.path)) {
        form.setError(issue.path as never, { message: issue.message }, { shouldFocus: first });
        first = false;
      } else {
        elsewhere.push(issue.message);
      }
    }
    setFieldErrors(custom);
    setError(elsewhere.length ? [...new Set(elsewhere)].join(' ') : undefined);
  }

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
    if (!result.ok) return showServerErrors(result.error);
    let failed: string | undefined;
    if (photo && (files.length > 0 || signature)) {
      setStatus('uploading');
      if (files.length > 0) failed = await uploadPhotos(result.data.id, files, photo.maxLongEdgePx);
      if (signature) failed ??= await uploadSignature(result.data.id, signature);
    }
    setStatus('done');
    // `new` opens the ticket with the "Print labels" prompt (spec §5.5).
    router.push(`/tickets/${result.data.id}?new=1${failed ? '&photos=failed' : ''}`);
  });

  return (
    <form
      onSubmit={submit}
      onKeyDown={nextFieldOnEnter}
      noValidate
      className="grid items-start gap-5 lg:grid-cols-[minmax(20rem,26rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]"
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
            <FormRow id="phone" label={STRINGS.intake.phoneLookup} error={errors.phone?.message} required>
              <div className="flex gap-2">
                <Controller
                  control={form.control}
                  name="phone"
                  render={({ field }) => (
                    <PhoneInput
                      id="phone"
                      countries={phone.countries}
                      defaultCountry={phone.defaultCountry}
                      onValueChange={field.onChange}
                      inputProps={{
                        autoComplete: 'off',
                        'aria-required': true,
                        onBlur: field.onBlur,
                        ...describedBy('phone', errors.phone?.message),
                        onKeyDown: (event) => {
                          if (event.key !== 'Enter') return;
                          event.preventDefault();
                          void find();
                        },
                      }}
                    />
                  )}
                />
                <Button type="button" variant="outline" className="h-11" disabled={finding} onClick={find}>
                  {finding ? STRINGS.intake.finding : STRINGS.intake.find}
                </Button>
              </div>
            </FormRow>
            <FormRow
              id="fullName"
              label={STRINGS.customers.fullName}
              error={errors.fullName?.message}
              required
            >
              <Input
                autoComplete="off"
                aria-required
                className="h-11"
                {...describedBy('fullName', errors.fullName?.message)}
                {...register('fullName')}
              />
            </FormRow>
            <FormRow id="email" label={STRINGS.customers.email} error={errors.email?.message} required>
              <Input
                type="email"
                autoComplete="off"
                className="h-11"
                required
                {...describedBy('email', errors.email?.message)}
                {...register('email')}
              />
            </FormRow>
            <details>
              <summary className="min-h-11 content-center text-sm font-medium text-primary">
                {STRINGS.intake.moreCustomer}
              </summary>
              <div className="flex flex-col gap-4 pb-2">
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

      <Step n={2} title={STRINGS.intake.itemStep} className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
        {serviceTypes.length > 1 ? (
          <fieldset aria-describedby={errors.serviceTypeId ? 'serviceTypeId-error' : undefined}>
            <legend className="mb-2 text-sm font-medium">
              {STRINGS.tickets.serviceType} <RequiredMark />
            </legend>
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
        <ol className="flex flex-col gap-4">
          {items.fields.map((item, index) => {
            const itemErrors = errors.items?.[index];
            return (
              <li key={item.id} className="rounded-xl border p-4">
                <div className="mb-3 flex min-h-11 items-center justify-between gap-2">
                  <h3 className="font-semibold">{fmt(STRINGS.intake.itemHeading, { n: index + 1 })}</h3>
                  {items.fields.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-11"
                      aria-label={fmt(STRINGS.intake.removeItem, { n: index + 1 })}
                      onClick={() => items.remove(index)}
                    >
                      <Trash2 aria-hidden className="size-4" />
                      {STRINGS.intake.remove}
                    </Button>
                  ) : null}
                </div>
                <Controller
                  control={form.control}
                  name={`items.${index}.accessories`}
                  render={({ field: chips }) => (
                    <ItemFields
                      idPrefix={`item-${index}`}
                      field={(name) => register(`items.${index}.${name}`)}
                      errors={{
                        itemType: itemErrors?.itemType?.message,
                        problem: itemErrors?.problem?.message,
                      }}
                      identifierLabel={identifierLabel}
                      accessories={{ value: chips.value ?? [], onChange: chips.onChange }}
                      problemRequired={index === 0}
                    />
                  )}
                />
              </li>
            );
          })}
        </ol>
        {items.fields.length < MAX_ITEMS ? (
          <Button
            type="button"
            variant="outline"
            className="h-11 self-start"
            onClick={() => items.append(EMPTY_ITEM, { focusName: `items.${items.fields.length}.itemType` })}
          >
            <Plus aria-hidden className="size-4" />
            {STRINGS.intake.addItem}
          </Button>
        ) : null}
        <CustomFieldInputs
          definitions={definitions}
          field={(key) => register(`customFields.${key}`)}
          errors={fieldErrors}
        />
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
              min={today}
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
        <FormRow id="intakeNote" label={STRINGS.intake.intakeNote}>
          <Textarea id="intakeNote" className="min-h-20" {...register('intakeNote')} />
        </FormRow>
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
          <SignaturePad onChange={setSignature} />
        </Step>
      ) : null}

      {/* Last, across both columns: the form is finished before the button is reached. */}
      <div className="flex flex-col gap-3 lg:col-span-2 lg:flex-row lg:items-center lg:justify-end">
        <ErrorText message={error} />
        {problems > 0 ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {fmt(problems === 1 ? STRINGS.intake.fixOne : STRINGS.intake.fixMany, { n: problems })}
          </p>
        ) : null}
        <Button type="submit" className="h-12 text-base shadow-md lg:min-w-72" disabled={busy}>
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
