'use client';

import { useState, useTransition } from 'react';
import { CheckboxRow, describedBy, ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { Panel } from '@/components/app/panel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { SettingsForm as Settings } from '@/server/services/tenancy';
import { useStrings } from '@/components/app/vocabulary';
import { WORD_KEYS } from '@/shared/domain/vocabulary';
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
  const [errors, setErrors] = useState<Record<string, string[]>>({});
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
            many: String(data.get(`word.${key}.many`) ?? ''),
          },
        ]),
      ),
    };
    setSaved(false);
    start(async () => {
      const result = await saveSettingsAction(input);
      setErrors(result.ok ? {} : (result.error.fieldErrors ?? {}));
      setError(result.ok ? undefined : result.error.message);
      setSaved(result.ok);
    });
  }

  const problem = (name: string) => {
    if (!errors[name]) return undefined;
    return errors[name].includes('colour_too_pale') ? text.colourTooPale : STRINGS.errors.QZ_VALIDATION;
  };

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
    return (
      <FormRow id={name} label={text[name]} error={problem(name)}>
        <Input
          {...describedBy(name, problem(name))}
          name={name}
          type={type}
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
    <form onSubmit={submit} className="flex max-w-xl flex-col gap-4">
      <Panel title={text.business}>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">{text.businessHint}</p>
          {field('name')}
          {field('displayName')}
          {field('phone', 'tel')}
          {field('email', 'email')}
          <FormRow id="address" label={text.address}>
            <Textarea id="address" name="address" maxLength={300} defaultValue={settings.address} />
          </FormRow>
          {field('website', 'url')}
        </div>
      </Panel>

      <Panel title={text.look}>
        <div className="flex flex-col gap-4">
          <LogoUpload
            logoUrl={logoUrl}
            uploaded={logoUrl !== null && logoUrl !== (settings.logoUrl || null)}
          />
          {field('logoUrl', 'url')}
          <FormRow id="color" label={text.color} error={problem('color')}>
            <input
              {...describedBy('color', problem('color'))}
              name="color"
              type="color"
              defaultValue={settings.color}
              className="h-11 w-24 rounded-lg border"
            />
          </FormRow>
          <p className="text-sm text-muted-foreground">{text.colorHint}</p>
        </div>
      </Panel>

      <Panel title={text.region}>
        <div className="flex flex-col gap-4">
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
          </FormRow>
          {settings.prefixLocked ? (
            <p className="text-sm text-muted-foreground">{text.prefixLocked}</p>
          ) : null}
        </div>
      </Panel>

      <Panel title={text.customerPage}>
        {check('customerStatusPage')}
        {check('showItemSummary')}
        {check('showExpectedDate')}
      </Panel>

      <Panel title={text.emails}>
        <p className="mb-2 text-sm text-muted-foreground">{text.emailsHint}</p>
        {check('notifyTicketCreated')}
        {check('notifyStageChanged')}
        {check('notifyEstimateReady')}
        {check('notifyReadyForPickup')}
      </Panel>

      <Panel title={text.photos}>
        <div className="flex flex-col gap-4">
          {check('photoUpload')}
          <FormRow id="maxPerTicket" label={text.maxPerTicket}>
            <Input
              id="maxPerTicket"
              name="maxPerTicket"
              type="number"
              min={1}
              max={100}
              required
              defaultValue={settings.maxPerTicket}
              className="h-11 w-28"
            />
          </FormRow>
        </div>
      </Panel>
      <Panel title={text.prices}>
        <FormRow id="taxPercent" label={text.taxPercent}>
          <Input
            id="taxPercent"
            name="taxPercent"
            type="number"
            min={0}
            max={100}
            step="0.01"
            required
            defaultValue={settings.taxPercent}
            className="h-11 w-28"
          />
          <p className="text-sm text-muted-foreground">{text.taxHint}</p>
        </FormRow>
      </Panel>

      <Panel title={text.words}>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">{text.wordsHint}</p>
          {WORD_KEYS.map((key) => (
            <fieldset key={key} className="grid gap-3 sm:grid-cols-2">
              <legend className="mb-2 text-sm font-medium">{text.wordNames[key]}</legend>
              {(['one', 'many'] as const).map((form) => (
                <FormRow
                  key={form}
                  id={`word-${key}-${form}`}
                  label={form === 'one' ? text.wordOne : text.wordMany}
                >
                  <Input
                    id={`word-${key}-${form}`}
                    name={`word.${key}.${form}`}
                    required
                    maxLength={30}
                    defaultValue={settings.vocabulary[key][form]}
                    className="h-11"
                  />
                </FormRow>
              ))}
            </fieldset>
          ))}
        </div>
      </Panel>

      <Panel title={text.ownBrand}>
        <ul className="divide-y text-sm">
          {[text.customDomain, text.appIcon, text.brandedSignIn].map((feature) => (
            <li key={feature} className="flex min-h-11 items-center justify-between gap-3">
              <span>{feature}</span>
              <span className="shrink-0 text-muted-foreground">{text.notYet}</span>
            </li>
          ))}
        </ul>
      </Panel>

      <ErrorText message={error} />
      {saved ? (
        <p role="status" className="text-sm">
          {STRINGS.presets.saved}
        </p>
      ) : null}
      <Button type="submit" className="h-11 self-start" disabled={pending}>
        {pending ? STRINGS.common.saving : STRINGS.common.save}
      </Button>
    </form>
  );
}
