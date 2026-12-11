'use client';

import { useState, useTransition } from 'react';
import { CheckboxRow, ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/app/phone-input';
import type { PhoneCountry } from '@/shared/domain/phone';
import type { Customer } from '@/server/services/customers';
import { PREFERRED_LANGUAGES } from '@/shared/domain/enums';
import { useStrings } from '@/components/app/vocabulary';
import { updateCustomerAction } from '../actions';

export function CustomerForm({
  customer,
  editable,
  phone,
}: {
  customer: Customer;
  editable: boolean;
  phone: { countries: PhoneCountry[]; defaultCountry: string };
}) {
  const STRINGS = useStrings();
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();
  const [pending, start] = useTransition();

  // Controlled by onSubmit (not `action`) so that the values stay in place after a failed save.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    start(async () => {
      const result = await updateCustomerAction({
        ...Object.fromEntries(data),
        id: customer.id,
        recordingConsent: data.has('recordingConsent'),
      });
      setMessage(
        result.ok
          ? { ok: true, text: STRINGS.customers.saved }
          : {
              ok: false,
              text: Object.values(result.error.fieldErrors ?? {})[0]?.[0] ?? result.error.message,
            },
      );
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <fieldset disabled={!editable} className="flex flex-col gap-4">
        <legend className="sr-only">{STRINGS.customers.edit}</legend>
        <FormRow id="fullName" label={STRINGS.customers.fullName} required>
          <Input id="fullName" name="fullName" defaultValue={customer.fullName} required className="h-11" />
        </FormRow>
        <FormRow id="phone" label={STRINGS.customers.phone} required>
          <PhoneInput
            id="phone"
            name="phone"
            countries={phone.countries}
            defaultCountry={phone.defaultCountry}
            defaultValue={customer.phone}
            inputProps={{ required: true }}
          />
        </FormRow>
        <FormRow id="email" label={STRINGS.customers.email} required>
          <Input
            id="email"
            name="email"
            type="email"
            defaultValue={customer.email ?? ''}
            className="h-11"
            required
          />
        </FormRow>
        <FormRow id="preferredLanguage" label={STRINGS.customers.language}>
          <NativeSelect
            id="preferredLanguage"
            name="preferredLanguage"
            defaultValue={customer.preferredLanguage}
          >
            {PREFERRED_LANGUAGES.map((language) => (
              <option key={language} value={language}>
                {STRINGS.language[language]}
              </option>
            ))}
          </NativeSelect>
        </FormRow>
        <CheckboxRow
          label={STRINGS.customers.consent}
          name="recordingConsent"
          defaultChecked={customer.recordingConsent}
        />
      </fieldset>
      {message && !message.ok ? <ErrorText message={message.text} /> : null}
      {message?.ok ? (
        <p role="status" className="text-sm">
          {message.text}
        </p>
      ) : null}
      {editable ? (
        <Button type="submit" className="h-11 self-start" disabled={pending}>
          {pending ? STRINGS.common.saving : STRINGS.common.save}
        </Button>
      ) : null}
    </form>
  );
}
