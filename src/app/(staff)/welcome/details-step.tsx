'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { describedBy, ErrorText, FormRow } from '@/components/app/form';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { LogoUpload } from '../admin/settings/logo-upload';
import { saveDetailsAction } from './actions';

type Values = { name: string; displayName: string; phone: string; email: string; address: string };

/** Setup step 1 (Q158): name and contact details, and the logo, which is saved as soon as it is chosen. */
export function DetailsStep({
  values,
  logoUrl,
  hasUploadedLogo,
  nextHref,
}: {
  values: Values;
  logoUrl: string | null;
  hasUploadedLogo: boolean;
  nextHref: string;
}) {
  const STRINGS = useStrings();
  const text = STRINGS.settings;
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget));
    start(async () => {
      const result = await saveDetailsAction(input);
      if (!result.ok) {
        const issues = result.error.issues ?? [];
        setErrors(Object.fromEntries(issues.toReversed().map((issue) => [issue.path, issue.message])));
        setError(issues.length ? undefined : result.error.message);
        return;
      }
      setErrors({});
      setError(undefined);
      toast.success(STRINGS.welcome.detailsSaved);
      router.push(nextHref);
    });
  }

  const field = (
    name: keyof Values,
    type: 'text' | 'tel' | 'email' = 'text',
    options: { required?: boolean; autoComplete?: string } = {},
  ) => (
    <FormRow id={name} label={text[name]} error={errors[name]} required={options.required}>
      <Input
        {...describedBy(name, errors[name])}
        name={name}
        type={type}
        required={options.required}
        autoComplete={options.autoComplete ?? 'off'}
        defaultValue={values[name]}
        className="h-11"
      />
    </FormRow>
  );

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <div className="grid gap-4 md:grid-cols-2">
          {field('name', 'text', { required: true, autoComplete: 'organization' })}
          {field('displayName')}
          {field('phone', 'tel', { autoComplete: 'tel' })}
          {field('email', 'email', { autoComplete: 'email' })}
        </div>
        <p className="text-sm text-muted-foreground">{STRINGS.welcome.contactHint}</p>
        <FormRow id="address" label={text.address} error={errors.address}>
          <Textarea
            {...describedBy('address', errors.address)}
            name="address"
            maxLength={300}
            defaultValue={values.address}
          />
        </FormRow>
        <ErrorText message={error} />
        <Button type="submit" className="h-11 self-start px-5" disabled={pending}>
          {pending ? STRINGS.common.saving : STRINGS.welcome.saveNext}
        </Button>
      </form>
      {/* Its own control, outside the form: the file is sent as soon as it is chosen. */}
      <LogoUpload logoUrl={logoUrl} uploaded={hasUploadedLogo} />
    </div>
  );
}
