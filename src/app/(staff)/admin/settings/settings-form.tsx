'use client';

import { SaveBar } from '@/components/app/save-bar';
import { useRef, useState, useTransition } from 'react';
import { CheckboxRow, describedBy, FormRow, NativeSelect } from '@/components/app/form';
import { FormSection } from '@/components/app/panel';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { SettingsForm as Settings } from '@/server/services/tenancy';
import { useStrings } from '@/components/app/vocabulary';
import { WORD_KEYS, pluralOf } from '@/shared/domain/vocabulary';
import { saveSettingsAction } from './actions';
import { LogoUpload } from './logo-upload';

const CHECKS = [
  'customerStatusPage',
  'showItemSummary',
  'showExpectedDate',
  'photoUpload',
  'notifyTicketCreated',
  'notifyStageChanged',
  'notifyEstimateReady',
  'notifyReadyForPickup',
] as const;

interface Options {
  timezones: string[];
  currencies: string[];
  countries: { code: string; name: string }[];
}

export function SettingsForm({
  settings,
  options,
  logoUrl,
}: {
  settings: Settings;
  options: Options;
  logoUrl: string | null;
}) {
  const STRINGS = useStrings();
  const text = STRINGS.settings;
  /** By full field path, such as `email` or `vocabulary.item.one`. */
  const [errors, setErrors] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input = {
      ...Object.fromEntries(data),
      ...Object.fromEntries(CHECKS.map((name) => [name, data.has(name)])),
      vocabulary: Object.fromEntries(
        WORD_KEYS.map((key) => [
          key,
          {
            one: String(data.get(`word.${key}.one`) ?? ''),
            many: pluralOf(String(data.get(`word.${key}.one`) ?? '')),
          },
        ]),
      ),
    };
    setSaved(false);
    start(async () => {
      const result = await saveSettingsAction(input);
      const issues = result.ok ? [] : (result.error.issues ?? []);
      // The first message per field; each field below shows its own reason.
      setErrors(Object.fromEntries(issues.toReversed().map((issue) => [issue.path, issue.message])));
      setError(result.ok ? undefined : result.error.message);
      setSaved(result.ok);
      if (issues.length) {
        // After React has drawn the messages: take the person to the first field to fix.
        requestAnimationFrame(() =>
          formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
        );
      }
    });
  }

  const problem = (name: string): string | undefined => errors[name];
  /** A changed word is checked as one word and its plural; either problem is shown on the one box. */
  const wordProblem = (key: string) =>
    errors[`vocabulary.${key}.one`] || errors[`vocabulary.${key}.many`] || errors.vocabulary
      ? STRINGS.validation.word
      : undefined;

  const select = (
    name: 'timezone' | 'currency' | 'defaultCountry',
    choices: { code: string; name: string }[],
  ) => (
    <FormRow id={name} label={text[name]} error={problem(name)}>
      <NativeSelect {...describedBy(name, problem(name))} name={name} defaultValue={settings[name]}>
        {choices.map((choice) => (
          <option key={choice.code} value={choice.code}>
            {choice.name}
          </option>
        ))}
      </NativeSelect>
    </FormRow>
  );

  const field = (
    name: 'name' | 'displayName' | 'phone' | 'email' | 'website' | 'logoUrl',
    type: 'text' | 'tel' | 'email' | 'url' = 'text',
  ) => {
    const required = name === 'name';
    return (
      <FormRow id={name} label={text[name]} error={problem(name)} required={required}>
        <Input
          {...describedBy(name, problem(name))}
          name={name}
          type={type}
          required={required}
          defaultValue={settings[name]}
          className="h-11"
        />
      </FormRow>
    );
  };

  const check = (name: (typeof CHECKS)[number]) => (
    <CheckboxRow name={name} label={text[name]} defaultChecked={settings[name]} />
  );

  return (
    <form ref={formRef} onSubmit={submit} className="flex flex-col gap-8">
      <FormSection title={text.business} description={text.businessHint}>
        <div className="grid gap-4 md:grid-cols-2">
          {field('name')}
          {field('displayName')}
          {field('phone', 'tel')}
          {field('email', 'email')}
        </div>
        <FormRow id="address" label={text.address} error={problem('address')}>
          <Textarea
            {...describedBy('address', problem('address'))}
            name="address"
            maxLength={300}
            defaultValue={settings.address}
          />
        </FormRow>
        {field('website', 'url')}
      </FormSection>

      <FormSection title={text.look} description={text.colorHint}>
        <LogoUpload logoUrl={logoUrl} uploaded={logoUrl !== null && logoUrl !== (settings.logoUrl || null)} />
        {field('logoUrl', 'url')}
        <FormRow id="color" label={text.color} error={problem('color')}>
          <input
            {...describedBy('color', problem('color'))}
            name="color"
            type="color"
            defaultValue={settings.color}
            className="h-11 w-24 cursor-pointer rounded-lg border p-1"
          />
        </FormRow>
      </FormSection>

      <FormSection title={text.region}>
        <div className="grid gap-4 md:grid-cols-2">
          {select(
            'timezone',
            options.timezones.map((zone) => ({ code: zone, name: zone })),
          )}
          {select('defaultCountry', options.countries)}
          {select(
            'currency',
            options.currencies.map((code) => ({ code, name: code })),
          )}
          <FormRow id="ticketPrefix" label={text.ticketPrefix} error={problem('ticketPrefix')}>
            <Input
              {...describedBy('ticketPrefix', problem('ticketPrefix'))}
              name="ticketPrefix"
              maxLength={5}
              // Read-only, not disabled: the value must still be sent with the form.
              readOnly={settings.prefixLocked}
              defaultValue={settings.ticketPrefix}
              className="h-11 w-28 uppercase read-only:bg-muted"
            />
            {settings.prefixLocked ? (
              <p className="text-sm text-muted-foreground">{text.prefixLocked}</p>
            ) : null}
          </FormRow>
        </div>
      </FormSection>

      <FormSection title={text.customerPage}>
        <div>
          {check('customerStatusPage')}
          {check('showItemSummary')}
          {check('showExpectedDate')}
        </div>
      </FormSection>

      <FormSection title={text.emails} description={text.emailsHint}>
        <div>
          {check('notifyTicketCreated')}
          {check('notifyStageChanged')}
          {check('notifyEstimateReady')}
          {check('notifyReadyForPickup')}
        </div>
      </FormSection>

      <FormSection title={text.photos}>
        {check('photoUpload')}
        <FormRow id="maxPerTicket" label={text.maxPerTicket} error={problem('maxPerTicket')} required>
          <Input
            {...describedBy('maxPerTicket', problem('maxPerTicket'))}
            name="maxPerTicket"
            type="number"
            min={1}
            max={100}
            required
            defaultValue={settings.maxPerTicket}
            className="h-11 w-28"
          />
        </FormRow>
      </FormSection>

      <FormSection title={text.prices} description={text.taxHint}>
        <FormRow id="taxPercent" label={text.taxPercent} error={problem('taxPercent')} required>
          <Input
            {...describedBy('taxPercent', problem('taxPercent'))}
            name="taxPercent"
            type="number"
            min={0}
            max={100}
            step="0.01"
            required
            defaultValue={settings.taxPercent}
            className="h-11 w-28"
          />
        </FormRow>
      </FormSection>

      <FormSection title={text.words} description={text.wordsHint}>
        <div className="grid gap-4 sm:grid-cols-2">
          {WORD_KEYS.map((key) => (
            <FormRow
              key={key}
              id={`word-${key}-one`}
              label={text.wordNames[key]}
              error={wordProblem(key)}
              required
            >
              <Input
                {...describedBy(`word-${key}-one`, wordProblem(key))}
                name={`word.${key}.one`}
                required
                maxLength={30}
                defaultValue={settings.vocabulary[key].one}
                className="h-11"
              />
            </FormRow>
          ))}
        </div>
      </FormSection>

      <FormSection title={text.ownBrand}>
        <ul className="divide-y text-sm">
          {[text.customDomain, text.appIcon, text.brandedSignIn].map((feature) => (
            <li key={feature} className="flex min-h-11 items-center justify-between gap-3">
              <span>{feature}</span>
              <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">
                {text.notYet}
              </span>
            </li>
          ))}
        </ul>
      </FormSection>

      <SaveBar
        pending={pending}
        error={error}
        saved={saved}
        savedText={STRINGS.presets.saved}
        label={STRINGS.common.save}
        pendingLabel={STRINGS.common.saving}
      />
    </form>
  );
}
