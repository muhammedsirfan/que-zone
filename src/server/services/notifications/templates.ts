import { fill, type Vocabulary } from '@/shared/domain/vocabulary';
import { fmt, STRINGS } from '@/shared/strings/en';
import {
  emailButton,
  emailButtonPair,
  emailContact,
  emailFacts,
  emailFrame,
  emailPanel,
  emailText,
  escapeHtml,
  safeUrl,
} from './email-layout';

export const TEMPLATE_KEYS = [
  'ticket_created',
  'stage_changed',
  'estimate_ready',
  'ready_for_pickup',
  'tracking_link',
] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

/**
 * Everything a template may use. There is no field for notes, findings or any other internal text, so an
 * email cannot carry them (spec §9: "never internal notes").
 */
export interface TemplateInput {
  key: TemplateKey;
  vocabulary: Vocabulary;
  business: {
    name: string;
    logoUrl: string | null;
    color: string;
    phone: string | null;
    email: string | null;
    address: string | null;
    website: string | null;
  };
  customerName: string | null;
  ticketNumber: string;
  /** The customer-facing name of the new step, for `stage_changed`. */
  stageLabel?: string;
  /** The estimate total, already formatted with its currency, for `estimate_ready`. */
  estimateTotal?: string;
  /** Null when the customer link is switched off. */
  trackingUrl: string | null;
  /** The assistant's call and chat pages (M32), when the company offers them; null otherwise. */
  assistant?: { callUrl: string | null; chatUrl: string | null } | null;
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

const parts = (key: TemplateKey) => {
  const t = STRINGS.email;
  switch (key) {
    case 'ticket_created':
      return { ...t.created, open: t.open };
    case 'stage_changed':
      return { ...t.stageChanged, open: t.open };
    case 'estimate_ready':
      return t.estimateReady;
    case 'ready_for_pickup':
      return { ...t.readyForPickup, open: t.open };
    case 'tracking_link':
      return { ...t.trackingLink, open: t.open };
  }
};

export function renderEmail(input: TemplateInput): RenderedEmail {
  const { vocabulary, business, ticketNumber } = input;
  const say = (template: string) =>
    fmt(fill(template, vocabulary), {
      number: ticketNumber,
      stage: input.stageLabel ?? '',
      name: input.customerName ?? '',
      business: business.name,
    });
  const t = parts(input.key);
  const greeting = say(input.customerName ? STRINGS.email.hello : STRINGS.email.helloAnyone);
  const subject = say(t.subject);
  const headline = say(t.headline);
  const body = say(t.body);
  const open = say(t.open);
  const link = safeUrl(input.trackingUrl);
  const contact = [business.phone, business.email, business.address, business.website].filter(
    (line): line is string => !!line,
  );
  const footer = say(STRINGS.email.sentBy);
  const callUrl = link && safeUrl(input.assistant?.callUrl ?? null);
  const chatUrl = link && safeUrl(input.assistant?.chatUrl ?? null);
  const askTitle = say(STRINGS.email.assistantTitle);
  const askLine = say(STRINGS.email.assistant);
  const callLabel = say(STRINGS.email.callButton);
  const chatLabel = say(STRINGS.email.chatButton);
  const stage = input.key === 'stage_changed' && input.stageLabel ? input.stageLabel : null;
  const total = input.key === 'estimate_ready' && input.estimateTotal ? input.estimateTotal : null;
  const totalLabel = say(STRINGS.email.totalLabel);

  const text = [
    greeting,
    '',
    body,
    ...(total ? ['', `${totalLabel}: ${total}`] : []),
    ...(link ? ['', `${open}:`, link] : []),
    ...(callUrl || chatUrl
      ? [
          '',
          askTitle,
          askLine,
          ...(callUrl ? [`${callLabel}: ${callUrl}`] : []),
          ...(chatUrl ? [`${chatLabel}: ${chatUrl}`] : []),
        ]
      : []),
    '',
    ...(contact.length ? [say(STRINGS.email.contact), ...contact, ''] : []),
    footer,
  ].join('\n');

  const assistantButtons =
    callUrl && chatUrl
      ? emailButtonPair(
          emailButton(callUrl, callLabel, 'secondary', true),
          emailButton(chatUrl, chatLabel, 'outline', true),
        )
      : callUrl
        ? emailButton(callUrl, callLabel, 'secondary')
        : chatUrl
          ? emailButton(chatUrl, chatLabel, 'outline')
          : '';

  const content = [
    emailText.p(greeting),
    emailText.p(body, 'margin-bottom:22px'),
    emailFacts([
      { label: say(STRINGS.email.ticketLabel), value: ticketNumber },
      ...(stage ? [{ label: say(STRINGS.email.stepLabel), value: stage }] : []),
      ...(total ? [{ label: totalLabel, value: total }] : []),
    ]),
    link
      ? `${emailButton(link, open, 'primary', true)}
<div style="height:12px;line-height:12px;font-size:0">&nbsp;</div>
${emailText.small(`${escapeHtml(say(STRINGS.email.linkHint))}<br><a href="${escapeHtml(link)}" style="${emailText.linkStyle}">${escapeHtml(link)}</a>`, 'margin-bottom:24px')}`
      : '',
    assistantButtons ? emailPanel(askTitle, askLine, assistantButtons) : '',
  ].join('\n');

  const html = emailFrame({
    preheader: body,
    senderName: business.name,
    logoUrl: business.logoUrl,
    headline,
    body: content,
    contactHtml: contact.length ? emailContact(say(STRINGS.email.contact), contact) : null,
    footer,
  });

  return { subject, text, html };
}
