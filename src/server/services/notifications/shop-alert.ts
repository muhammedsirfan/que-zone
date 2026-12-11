import { fill, type Vocabulary } from '@/shared/domain/vocabulary';
import { fmt, STRINGS } from '@/shared/strings/en';
import { emailButton, emailFacts, emailFrame, emailText } from './email-layout';

/** A call-back request, a customer message, or the customer's decision on an estimate (Q159). */
export type ShopAlertKind = 'callback' | 'message' | 'approved' | 'rejected';

export interface ShopAlertInput {
  kind: ShopAlertKind;
  vocabulary: Vocabulary;
  businessName: string;
  ticketNumber: string;
  customerName: string;
  /** The customer's message, or the note on a call-back request. Customer text: always escaped. */
  text: string | null;
  preferredTime: string | null;
  /** The estimate total, formatted, for a decision. */
  estimateTotal?: string;
  /** The ticket in the staff app. */
  ticketUrl: string;
}

/**
 * The email the company gets when a customer asks for a call back, writes to the shop (M38, Q154), or approves
 * or declines an estimate from the status page (Q159). Goes to
 * the company's own contact address, so it may name the customer; it never carries their phone or email.
 */
export function renderShopAlert(input: ShopAlertInput) {
  const t = STRINGS.email.shopAlert;
  const say = (template: string) =>
    fmt(fill(template, input.vocabulary), { number: input.ticketNumber, customer: input.customerName });
  const subject = say(t[`${input.kind}Subject`]);
  const intro = say(t[`${input.kind}Body`]);
  const open = say(t.open);
  const facts = [
    { label: say(t.ticket), value: input.ticketNumber },
    { label: t.customer, value: input.customerName },
    ...(input.estimateTotal ? [{ label: say(t.estimate), value: input.estimateTotal }] : []),
    ...(input.preferredTime ? [{ label: t.preferred, value: input.preferredTime }] : []),
  ];
  const textLines = [
    intro,
    '',
    ...facts.map((f) => `${f.label}: ${f.value}`),
    ...(input.text ? ['', `${t.said}:`, input.text] : []),
    '',
    `${open}: ${input.ticketUrl}`,
  ];
  const html = emailFrame({
    preheader: intro,
    senderName: input.businessName,
    badge: input.ticketNumber,
    headline: subject,
    body: [
      emailText.p(intro, 'margin-bottom:18px'),
      emailFacts(facts),
      input.text ? emailText.p(`${t.said}:`, 'font-weight:700;margin-bottom:4px') : '',
      input.text ? emailText.p(input.text, 'white-space:pre-wrap;margin-bottom:22px') : '',
      emailButton(input.ticketUrl, open, 'primary', true),
    ].join('\n'),
    footer: fmt(STRINGS.email.sentBy, { business: STRINGS.app.name }),
    poweredBy: false,
  });
  return { subject, text: textLines.join('\n'), html };
}
