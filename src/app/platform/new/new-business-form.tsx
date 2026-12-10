'use client';

import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { Panel } from '@/components/app/panel';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { fmt, STRINGS } from '@/shared/strings/en';
import { createBusinessAction } from '../actions';
import { CopyLink } from '../signin-link';

type Created = {
  name: string;
  adminEmail: string;
  signInLink: string;
  emailed: 'sent' | 'logged' | 'failed';
};

export function NewBusinessForm({
  types,
  plan,
}: {
  types: { id: string; name: string; description: string }[];
  /** The plan and band select, drawn on the server. */
  plan: React.ReactNode;
}) {
  const text = STRINGS.platform;
  const [created, setCreated] = useState<Created>();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    start(async () => {
      const result = await createBusinessAction(input);
      if (result.ok) return setCreated(result.data);
      setErrors(result.error.fieldErrors ?? {});
      setError(result.error.fieldErrors ? undefined : result.error.message);
    });
  }

  if (created) {
    return (
      <Panel>
        <p className="flex items-center gap-3 text-lg font-semibold">
          <CheckCircle2 aria-hidden className="size-6 text-success" />
          {fmt(text.doneTitle, { name: created.name })}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">{text.doneBody}</p>
        <dl className="mt-4 grid gap-3 rounded-xl bg-muted p-4 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
          <dt className="text-muted-foreground">{text.signInEmail}</dt>
          <dd className="font-mono break-all select-all">{created.adminEmail}</dd>
        </dl>
        <p className="mt-4 text-sm" role="status">
          {created.emailed === 'failed' ? text.notEmailed : fmt(text.emailed, { email: created.adminEmail })}
        </p>
        <div className="mt-3">
          <CopyLink link={created.signInLink} />
        </div>
        <p className="text-sm text-muted-foreground">{text.link.hint}</p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/platform" className={buttonVariants({ className: 'h-11 px-4' })}>
            {text.back}
          </Link>
          <Button type="button" variant="outline" className="h-11" onClick={() => setCreated(undefined)}>
            {text.another}
          </Button>
        </div>
      </Panel>
    );
  }

  const fieldError = (name: string) => errors[name]?.[0];
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <Step n={1} title={STRINGS.platform.steps.company}>
        <div className="grid items-start gap-5 md:grid-cols-2">
          <FormRow id="name" label={text.name} error={fieldError('name')}>
            <Input id="name" name="name" autoComplete="off" />
          </FormRow>
          <FormRow id="businessTypeId" label={text.type} error={fieldError('businessTypeId')}>
            <NativeSelect id="businessTypeId" name="businessTypeId" defaultValue={types[0]?.id}>
              {types.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </NativeSelect>
            {types.length === 0 ? <p className="text-sm text-destructive">{text.typeNone}</p> : null}
            <p className="text-sm text-muted-foreground">{text.typeHint}</p>
          </FormRow>
        </div>
      </Step>
      <Step n={2} title={STRINGS.platform.steps.type}>
        <div className="flex flex-col gap-5">
          {plan}
          {fieldError('planId') || fieldError('bandId') ? (
            <p role="alert" className="text-sm text-destructive">
              {STRINGS.validation.required}
            </p>
          ) : null}
          <FormRow id="trialDays" label={text.trialDays} error={fieldError('trialDays')}>
            <Input
              id="trialDays"
              name="trialDays"
              type="number"
              min={0}
              max={90}
              defaultValue={14}
              className="w-28"
            />
          </FormRow>
        </div>
      </Step>
      <Step n={3} title={STRINGS.platform.steps.admin}>
        <div className="grid items-start gap-5 md:grid-cols-2">
          <FormRow id="adminName" label={text.adminName} error={fieldError('adminName')}>
            <Input id="adminName" name="adminName" autoComplete="off" />
          </FormRow>
          <FormRow id="adminEmail" label={text.adminEmail} error={fieldError('adminEmail')}>
            <Input id="adminEmail" name="adminEmail" type="email" autoComplete="off" />
          </FormRow>
        </div>
      </Step>
      <details className="rounded-2xl border bg-card p-5 shadow-card">
        <summary className="min-h-11 content-center text-sm font-medium text-primary">{text.more}</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormRow id="timezone" label={text.timezone}>
            <Input id="timezone" name="timezone" placeholder="Asia/Dubai" />
          </FormRow>
          <FormRow id="currency" label={text.currency} error={fieldError('currency')}>
            <Input id="currency" name="currency" placeholder="AED" />
          </FormRow>
          <FormRow id="defaultCountry" label={text.country} error={fieldError('defaultCountry')}>
            <Input id="defaultCountry" name="defaultCountry" placeholder="AE" />
          </FormRow>
          <FormRow id="ticketPrefix" label={text.prefix} error={fieldError('ticketPrefix')}>
            <Input id="ticketPrefix" name="ticketPrefix" placeholder="QZ" />
          </FormRow>
        </div>
      </details>
      <ErrorText message={error} />
      <Button type="submit" className="h-12 self-start px-6 text-base" disabled={pending}>
        {pending ? text.creating : text.submit}
      </Button>
    </form>
  );
}

const STEP_COUNT = 3;

/** One numbered part of the form, so the owner sees how far along they are. */
function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section
      aria-label={fmt(STRINGS.platform.steps.step, { n, total: STEP_COUNT })}
      className="rounded-2xl border bg-card p-5 shadow-card sm:p-6"
    >
      <h2 className="mb-4 flex items-center gap-3 text-base font-medium">
        <span
          aria-hidden
          className="flex size-7 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground"
        >
          {n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}
