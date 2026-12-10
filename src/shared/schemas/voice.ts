import { z } from 'zod';
import { CALL_CHANNELS, CALL_OUTCOMES, PREFERRED_LANGUAGES } from '@/shared/domain/enums';
import { STRINGS } from '@/shared/strings/en';
import { optionalText } from './common';

/** Forms send checkboxes as 'on' or nothing. */
const checkbox = z.preprocess((value) => value === true || value === 'on' || value === 'true', z.boolean());
const time = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);

/** Monday first: the order the hours form shows. 0 = Monday … 6 = Sunday. */
export const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6] as const;

/**
 * `businesses.settings.voice` (spec §6.6). Off until the admin switches it on (Q111). An empty `hours` list
 * means the business has not set opening hours.
 */
export const VoiceConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    // All three until the company chooses (M34): a Standard company has chat but no voice screen to pick them on.
    languages: z.array(z.enum(PREFERRED_LANGUAGES)).default(['en', 'ar', 'hi']),
    greeting: z
      .object({
        en: z.string().max(500).default(''),
        ar: z.string().max(500).default(''),
        hi: z.string().max(500).default(''),
      })
      .prefault({}),
    hours: z.array(z.object({ day: z.number().int().min(0).max(6), open: time, close: time })).default([]),
  })
  .prefault({});
export type VoiceConfig = z.infer<typeof VoiceConfigSchema>;

/** The voice settings form, sent as flat text fields (`open_0`, `close_0`, … for the hours). */
export const VoiceSettingsFormSchema = z
  .object({
    enabled: checkbox.default(false),
    lang_en: checkbox.default(false),
    lang_ar: checkbox.default(false),
    lang_hi: checkbox.default(false),
    greeting_en: optionalText(500),
    greeting_ar: optionalText(500),
    greeting_hi: optionalText(500),
    ...Object.fromEntries(
      WEEKDAYS.flatMap((d) => [
        [`open_${d}`, optionalText(5).pipe(time.optional())],
        [`close_${d}`, optionalText(5).pipe(time.optional())],
      ]),
    ),
  })
  .transform((form, ctx): VoiceConfig => {
    const values = form as Record<string, string | boolean | undefined>;
    const languages = PREFERRED_LANGUAGES.filter((l) => values[`lang_${l}`] === true);
    if (languages.length === 0) {
      ctx.addIssue({ code: 'custom', path: ['lang_en'], message: STRINGS.voice.needLanguage });
    }
    const hours: VoiceConfig['hours'] = [];
    for (const day of WEEKDAYS) {
      const open = values[`open_${day}`] as string | undefined;
      const close = values[`close_${day}`] as string | undefined;
      if (!open && !close) continue;
      if (!open || !close || close <= open) {
        ctx.addIssue({ code: 'custom', path: [`open_${day}`], message: STRINGS.voice.badHours });
        continue;
      }
      hours.push({ day, open, close });
    }
    return {
      enabled: form.enabled,
      languages,
      greeting: { en: form.greeting_en ?? '', ar: form.greeting_ar ?? '', hi: form.greeting_hi ?? '' },
      hours,
    };
  });

export const ApiKeyCreateSchema = z.object({
  name: z.string().trim().min(1, STRINGS.validation.required).max(60),
});

// ---------------------------------------------------------------- agent API (spec §9)

const ticketNumber = z.string().trim().min(1).max(40);

export const AgentLookupSchema = z.object({
  ticketNumber,
  callerPhone: z.string().trim().min(4).max(40),
});

export const AgentNoteSchema = z.object({ body: z.string().trim().min(1).max(2000) });

export const AgentCallbackSchema = z.object({
  preferredTime: optionalText(200),
  note: optionalText(1000),
});

export const StartCallSchema = z.object({
  channel: z.enum(CALL_CHANNELS).default('phone'),
  language: z.enum(PREFERRED_LANGUAGES).default('en'),
  /** Only the last four digits are kept (Q114). */
  callerPhone: optionalText(40),
  externalId: optionalText(200),
});

export const EndCallSchema = z.object({
  durationSeconds: z.coerce
    .number()
    .int()
    .min(0)
    .max(4 * 3600),
  outcome: z.enum(CALL_OUTCOMES),
  summary: optionalText(2000),
  /** The ticket the call was about, when the agent found one. */
  ticketNumber: optionalText(40),
  verified: z.boolean().default(false),
});

/** The simulator form (spec §9 "Simulate call"): runs the same path as a real call. */
export const SimulateCallSchema = z.object({
  language: z.enum(PREFERRED_LANGUAGES),
  minutes: z.coerce.number({ error: STRINGS.validation.required }).min(0).max(240),
  outcome: z.enum(CALL_OUTCOMES),
  ticketNumber: optionalText(40),
  verified: checkbox.default(false),
});
