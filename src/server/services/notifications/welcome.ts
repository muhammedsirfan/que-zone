import { getEnv } from '@/server/env';
import { fmt, STRINGS } from '@/shared/strings/en';
import type { ChannelResult } from './channel';
import { EmailChannel } from './email-channel';
import { LogChannel } from './log-channel';

export interface WelcomeInput {
  to: string;
  adminName: string;
  businessName: string;
  /** The "choose your password" link. A credential: never logged or stored. */
  link: string;
}

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

/** The email a new company's first admin gets (M33): their sign-in email and the link to set a password. */
export function renderWelcome(input: Omit<WelcomeInput, 'to'> & { email: string }) {
  const t = STRINGS.email.welcome;
  const vars = { name: input.adminName, business: input.businessName, email: input.email };
  const lines = [
    fmt(t.hello, vars),
    fmt(t.body, vars),
    fmt(t.username, vars),
    t.expires,
    fmt(STRINGS.email.sentBy, { business: STRINGS.app.name }),
  ];
  const text = [lines[0], '', lines[1], '', input.link, '', lines[2], lines[3], '', lines[4]].join('\n');
  const p = (value: string) => `<p style="margin:0 0 16px">${escapeHtml(value)}</p>`;
  const html = [
    '<div style="font-family:system-ui,sans-serif;font-size:16px;line-height:1.5;color:#111;max-width:560px">',
    p(lines[0]!),
    p(lines[1]!),
    `<p style="margin:0 0 16px"><a href="${escapeHtml(input.link)}" style="display:inline-block;background:#2563eb;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">${escapeHtml(t.button)}</a></p>`,
    p(lines[2]!),
    p(lines[3]!),
    `<p style="margin:0;color:#666;font-size:14px">${escapeHtml(lines[4]!)}</p>`,
    '</div>',
  ].join('');
  return { subject: fmt(t.subject, vars), text, html };
}

/** Sends the welcome email. A failure is reported, never thrown, so the company is created either way. */
export async function sendWelcome(input: WelcomeInput): Promise<ChannelResult['status']> {
  const channel = getEnv().SMTP_HOST ? EmailChannel : LogChannel;
  const email = renderWelcome({ ...input, email: input.to });
  const result = await channel.send({ to: input.to, fromName: STRINGS.app.name, ...email });
  return result.status;
}
