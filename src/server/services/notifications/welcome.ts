import { getEnv } from '@/server/env';
import { fmt, STRINGS } from '@/shared/strings/en';
import type { ChannelResult } from './channel';
import { EmailChannel } from './email-channel';
import { emailButton, emailFrame, emailText, escapeHtml } from './email-layout';
import { LogChannel } from './log-channel';

export interface WelcomeInput {
  to: string;
  adminName: string;
  businessName: string;
  /** The "choose your password" link. A credential: never logged or stored. */
  link: string;
}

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
  const html = emailFrame({
    preheader: lines[1]!,
    senderName: STRINGS.app.name,
    headline: fmt(t.subject, vars),
    body: [
      emailText.p(lines[0]!),
      emailText.p(lines[1]!, 'margin-bottom:22px'),
      emailButton(input.link, t.button, 'primary', true),
      '<div style="height:22px;line-height:22px;font-size:0">&nbsp;</div>',
      emailText.p(lines[2]!),
      emailText.small(escapeHtml(lines[3]!)),
    ].join('\n'),
    footer: lines[4]!,
    poweredBy: false,
  });
  return { subject: fmt(t.subject, vars), text, html };
}

/** Sends the welcome email. A failure is reported, never thrown, so the company is created either way. */
export async function sendWelcome(input: WelcomeInput): Promise<ChannelResult['status']> {
  const channel = getEnv().SMTP_HOST ? EmailChannel : LogChannel;
  const email = renderWelcome({ ...input, email: input.to });
  const result = await channel.send({ to: input.to, fromName: STRINGS.app.name, ...email });
  return result.status;
}
