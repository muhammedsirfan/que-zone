import { DEFAULT_BRAND_COLOUR } from '@/shared/domain/colour';
import { fill, type Vocabulary } from '@/shared/domain/vocabulary';
import { fmt, STRINGS } from '@/shared/strings/en';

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

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

/** Only http(s) addresses become links or images. */
const safeUrl = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : null);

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
  const askLine = say(STRINGS.email.assistant);

  const text = [
    greeting,
    '',
    body,
    ...(link ? ['', `${open}:`, link] : []),
    ...(callUrl || chatUrl
      ? [
          '',
          askLine,
          ...(callUrl ? [`${STRINGS.voice.webCallLink}: ${callUrl}`] : []),
          ...(chatUrl ? [`${STRINGS.assistant.chatLink}: ${chatUrl}`] : []),
        ]
      : []),
    '',
    ...(contact.length ? [say(STRINGS.email.contact), ...contact, ''] : []),
    footer,
  ].join('\n');

  const logo = safeUrl(business.logoUrl);
  const color = /^#[0-9a-f]{6}$/i.test(business.color) ? business.color : DEFAULT_BRAND_COLOUR;
  const html = `<!doctype html>
<html lang="en"><body style="margin:0;padding:0;background:#f4f4f5;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#18181b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;border-top:6px solid ${color}">
<tr><td style="padding:24px">
${logo ? `<img src="${escapeHtml(logo)}" alt="" height="48" style="height:48px;margin-bottom:12px;border-radius:8px"><br>` : ''}
<p style="margin:0 0 4px;font-size:14px;color:#52525b">${escapeHtml(business.name)}</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">${escapeHtml(headline)}</h1>
<p style="margin:0 0 12px">${escapeHtml(greeting)}</p>
<p style="margin:0 0 20px">${escapeHtml(body)}</p>
${
  link
    ? `<p style="margin:0 0 20px"><a href="${escapeHtml(link)}" style="display:inline-block;background:${color};color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600">${escapeHtml(open)}</a></p>
<p style="margin:0 0 20px;font-size:13px;color:#52525b">${escapeHtml(say(STRINGS.email.linkHint))}<br><a href="${escapeHtml(link)}" style="color:#52525b;word-break:break-all">${escapeHtml(link)}</a></p>`
    : ''
}
${
  callUrl || chatUrl
    ? `<p style="margin:0 0 6px;font-size:14px">${escapeHtml(askLine)}</p>
<p style="margin:0 0 20px;font-size:14px">${[
        callUrl &&
          `<a href="${escapeHtml(callUrl)}" style="color:${color};font-weight:600">${escapeHtml(STRINGS.voice.webCallLink)}</a>`,
        chatUrl &&
          `<a href="${escapeHtml(chatUrl)}" style="color:${color};font-weight:600">${escapeHtml(STRINGS.assistant.chatLink)}</a>`,
      ]
        .filter(Boolean)
        .join(' &middot; ')}</p>`
    : ''
}
${
  contact.length
    ? `<p style="margin:0 0 4px;font-size:13px;font-weight:600">${escapeHtml(say(STRINGS.email.contact))}</p>
<p style="margin:0 0 16px;font-size:13px;color:#52525b;white-space:pre-line">${escapeHtml(contact.join('\n'))}</p>`
    : ''
}
<p style="margin:0;font-size:12px;color:#71717a">${escapeHtml(footer)}</p>
</td></tr></table></td></tr></table></body></html>`;

  return { subject, text, html };
}
