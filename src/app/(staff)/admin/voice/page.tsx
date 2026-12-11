import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/app/action-form';
import { CheckboxRow, FormRow, NativeSelect } from '@/components/app/form';
import { PageTitle, Panel } from '@/components/app/panel';
import { TicketTag } from '@/components/app/ticket-tag';
import { Input } from '@/components/ui/input';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { getBusiness } from '@/server/services/tenancy';
import { getVoiceOverview, listApiKeys, listCalls } from '@/server/services/voice';
import { formatDateTime } from '@/shared/domain/dates';
import { CALL_OUTCOMES, PREFERRED_LANGUAGES } from '@/shared/domain/enums';
import { formatMoney } from '@/shared/domain/money';
import { can } from '@/shared/permissions/can';
import { WEEKDAYS } from '@/shared/schemas/voice';
import { fmt } from '@/shared/strings/en';
import { createKeyAction, revokeKeyAction, saveVoiceSettingsAction, simulateCallAction } from './actions';
import { NewKeyForm } from './new-key-form';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.voice.title };
}

/** "6:05" */
const duration = (seconds: number | null) =>
  seconds === null ? '' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** The voice agent screen (spec §8 Voice): locked without voice in the plan, else settings, keys, simulator and call log. */
export default async function VoicePage() {
  const STRINGS = await getStrings();
  const v = STRINGS.voice;
  const { actor } = await requireSession();
  const manage = can(actor, 'voice.manage');
  if (!manage && !can(actor, 'voice.read')) notFound();
  const overview = await getVoiceOverview(actor);
  const { entitlements: ent, config } = overview;

  if (!ent.features.voice) {
    return (
      <>
        <PageTitle>{v.title}</PageTitle>
        <Panel>
          <h2 className="mb-2 text-lg font-semibold">{v.lockedTitle}</h2>
          <p className="mb-3 text-sm text-muted-foreground">{v.lockedBody}</p>
          <p className="text-sm font-medium">{v.lockedAction}</p>
          {can(actor, 'billing.read') ? (
            <Link href="/admin/billing" className="mt-3 inline-block text-sm text-primary underline">
              {STRINGS.billing.see}
            </Link>
          ) : null}
        </Panel>
      </>
    );
  }

  const { currency } = overview;
  // API keys, the simulator and the phone switch are for real phone calls: Premium only (Q150).
  const phone = ent.features.phone;
  const [{ timezone }, calls, keys] = await Promise.all([
    getBusiness(actor),
    listCalls(actor),
    manage ? listApiKeys(actor) : Promise.resolve([]),
  ]);
  const hours = new Map(config.hours.map((h) => [h.day, h]));

  return (
    <>
      <PageTitle>{v.title}</PageTitle>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Panel className="xl:col-span-2">
          <p className="text-sm">{fmt(v.webCallLine, { status: ent.voiceBlocked ? v.off : v.on })}</p>
          <p className="mt-1 text-sm">
            {ent.features.phone ? fmt(v.statusLine, { status: overview.open ? v.on : v.off }) : v.phoneLater}
          </p>
          {ent.voiceBlocked ? (
            <p role="alert" className="mt-3 rounded-lg border border-warning bg-warning-surface p-3 text-sm">
              {v.blocked}{' '}
              {can(actor, 'billing.read') ? (
                <Link href="/admin/billing" className="text-primary underline">
                  {STRINGS.billing.see}
                </Link>
              ) : null}
            </p>
          ) : null}
        </Panel>

        {manage ? (
          <Panel title={v.settings}>
            <ActionForm action={saveVoiceSettingsAction} submit={STRINGS.common.save}>
              {phone ? (
                <CheckboxRow name="enabled" label={v.enabled} defaultChecked={config.enabled} />
              ) : config.enabled ? (
                // Kept for when the company moves to Premium.
                <input type="hidden" name="enabled" value="on" />
              ) : null}
              <fieldset className="flex flex-col gap-1">
                <legend className="mb-1 text-sm font-medium">{v.languages}</legend>
                {PREFERRED_LANGUAGES.map((lang) => (
                  <CheckboxRow
                    key={lang}
                    name={`lang_${lang}`}
                    label={STRINGS.language[lang]}
                    defaultChecked={config.languages.includes(lang)}
                  />
                ))}
              </fieldset>
              <p className="text-sm text-muted-foreground">{v.greetingHint}</p>
              {PREFERRED_LANGUAGES.map((lang) => (
                <FormRow
                  key={lang}
                  id={`greeting-${lang}`}
                  label={fmt(v.greeting, { language: STRINGS.language[lang] })}
                >
                  <Input
                    id={`greeting-${lang}`}
                    name={`greeting_${lang}`}
                    maxLength={500}
                    dir={lang === 'ar' ? 'rtl' : undefined}
                    defaultValue={config.greeting[lang]}
                  />
                </FormRow>
              ))}
              <fieldset>
                <legend className="mb-1 text-sm font-medium">{v.hours}</legend>
                <p className="mb-2 text-sm text-muted-foreground">{v.hoursHint}</p>
                <div className="grid grid-cols-[auto_1fr_1fr] items-center gap-2 text-sm">
                  {WEEKDAYS.map((day) => (
                    <div key={day} className="contents">
                      <span>{v.days[day]}</span>
                      <Input
                        type="time"
                        name={`open_${day}`}
                        aria-label={`${v.days[day]}: ${v.opens}`}
                        defaultValue={hours.get(day)?.open}
                      />
                      <Input
                        type="time"
                        name={`close_${day}`}
                        aria-label={`${v.days[day]}: ${v.closes}`}
                        defaultValue={hours.get(day)?.close}
                      />
                    </div>
                  ))}
                </div>
              </fieldset>
            </ActionForm>
          </Panel>
        ) : null}

        <div className="flex flex-col gap-5">
          {manage && phone ? (
            <Panel title={v.keys}>
              <p className="mb-3 text-sm text-muted-foreground">{v.keysHint}</p>
              <NewKeyForm action={createKeyAction} />
              {keys.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">{v.noKeys}</p>
              ) : (
                <ul className="mt-4 flex flex-col divide-y text-sm">
                  {keys.map((key) => (
                    <li key={key.id} className="flex flex-wrap items-center gap-3 py-2">
                      <span className="flex-1">
                        <span className="font-medium">{key.name}</span>{' '}
                        <code className="font-mono text-xs text-muted-foreground">
                          {fmt(v.keyPrefix, { prefix: key.keyPrefix })}
                        </code>
                        <span className="block text-xs text-muted-foreground">
                          {key.lastUsedAt
                            ? fmt(v.lastUsed, { date: formatDateTime(key.lastUsedAt, timezone) })
                            : v.neverUsed}
                        </span>
                      </span>
                      {key.revokedAt ? (
                        <span className="rounded bg-muted px-2 py-0.5 text-xs">{v.revoked}</span>
                      ) : (
                        <ActionForm
                          action={revokeKeyAction.bind(null, key.id)}
                          submit={v.revoke}
                          variant="outline"
                          confirm={v.revokeConfirm}
                          label={`${v.revoke}: ${key.name}`}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          ) : null}

          {manage && phone ? (
            <Panel title={v.simulator}>
              <p className="mb-3 text-sm text-muted-foreground">{v.simulatorHint}</p>
              <ActionForm action={simulateCallAction} submit={v.simulate} done={v.simulated}>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormRow id="sim-language" label={v.language}>
                    <NativeSelect
                      id="sim-language"
                      name="language"
                      defaultValue={config.languages[0] ?? 'en'}
                    >
                      {PREFERRED_LANGUAGES.map((lang) => (
                        <option key={lang} value={lang}>
                          {STRINGS.language[lang]}
                        </option>
                      ))}
                    </NativeSelect>
                  </FormRow>
                  <FormRow id="sim-minutes" label={v.minutes}>
                    <Input
                      id="sim-minutes"
                      name="minutes"
                      type="number"
                      min={0}
                      step="0.5"
                      defaultValue={3}
                    />
                  </FormRow>
                  <FormRow id="sim-outcome" label={v.outcome}>
                    <NativeSelect id="sim-outcome" name="outcome" defaultValue="status_given">
                      {CALL_OUTCOMES.map((outcome) => (
                        <option key={outcome} value={outcome}>
                          {v.outcomes[outcome]}
                        </option>
                      ))}
                    </NativeSelect>
                  </FormRow>
                  <FormRow id="sim-ticket" label={v.ticketNumber}>
                    <Input id="sim-ticket" name="ticketNumber" maxLength={40} />
                  </FormRow>
                </div>
                <CheckboxRow name="verified" label={v.verified} defaultChecked />
              </ActionForm>
            </Panel>
          ) : null}
        </div>

        <Panel title={v.calls} className="xl:col-span-2">
          {calls.length === 0 ? (
            <p className="text-sm text-muted-foreground">{v.noCalls}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3 font-medium">{v.callTime}</th>
                    <th className="py-2 pr-3 font-medium">{v.language}</th>
                    <th className="py-2 pr-3 font-medium">{v.callLength}</th>
                    <th className="py-2 pr-3 font-medium">{v.outcome}</th>
                    <th className="py-2 pr-3 font-medium">{v.callTicket}</th>
                    <th className="py-2 pr-3 font-medium">{v.callCaller}</th>
                    <th className="py-2 text-right font-medium">{v.callCost}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {calls.map((call) => (
                    <tr key={call.id}>
                      <td className="py-2 pr-3 whitespace-nowrap">
                        {formatDateTime(call.startedAt, timezone)}
                      </td>
                      <td className="py-2 pr-3">{STRINGS.language[call.language]}</td>
                      <td className="py-2 pr-3 tabular-nums">
                        {call.durationSeconds === null ? v.inProgress : duration(call.durationSeconds)}
                      </td>
                      <td className="py-2 pr-3">{call.outcome ? v.outcomes[call.outcome] : ''}</td>
                      <td className="py-2 pr-3">
                        {call.ticketId && call.ticketNumber ? (
                          <Link href={`/tickets/${call.ticketId}`}>
                            <TicketTag number={call.ticketNumber} />
                          </Link>
                        ) : null}
                      </td>
                      <td className="py-2 pr-3 text-muted-foreground">
                        {call.callerLast4 ? fmt(v.callerEnding, { last4: call.callerLast4 }) : ''}
                      </td>
                      <td className="py-2 text-right tabular-nums">
                        {call.costMinor === null ? '' : formatMoney(call.costMinor, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
