'use client';

import { useState, useTransition } from 'react';
import { CheckboxRow, describedBy, ErrorText, FormRow } from '@/components/app/form';
import { Panel } from '@/components/app/panel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { SettingsForm as Settings } from '@/server/services/tenancy';
import { STRINGS } from '@/shared/strings/en';
import { saveSettingsAction } from './actions';

const text = STRINGS.settings;
const CHECKS = ['customerStatusPage', 'showItemSummary', 'showExpectedDate', 'photoUpload'] as const;

export function SettingsForm({ settings }: { settings: Settings }) {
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
    };
    setSaved(false);
    start(async () => {
      const result = await saveSettingsAction(input);
      setErrors(result.ok ? {} : (result.error.fieldErrors ?? {}));
      setError(result.ok ? undefined : result.error.message);
      setSaved(result.ok);
    });
  }

  const field = (
    name: 'displayName' | 'phone' | 'email' | 'website' | 'logoUrl',
    type: 'text' | 'tel' | 'email' | 'url' = 'text',
  ) => {
    const problem = errors[name] ? STRINGS.errors.QZ_VALIDATION : undefined;
    return (
      <FormRow id={name} label={text[name]} error={problem}>
        <Input
          {...describedBy(name, problem)}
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
          {field('displayName')}
          {field('phone', 'tel')}
          {field('email', 'email')}
          <FormRow id="address" label={text.address}>
            <Textarea id="address" name="address" maxLength={300} defaultValue={settings.address} />
          </FormRow>
          {field('website', 'url')}
          {field('logoUrl', 'url')}
          <FormRow id="color" label={text.color}>
            <input
              id="color"
              name="color"
              type="color"
              defaultValue={settings.color}
              className="h-11 w-24 rounded-lg border"
            />
          </FormRow>
        </div>
      </Panel>

      <Panel title={text.customerPage}>
        {check('customerStatusPage')}
        {check('showItemSummary')}
        {check('showExpectedDate')}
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
