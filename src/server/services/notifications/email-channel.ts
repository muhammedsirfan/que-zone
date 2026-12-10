import nodemailer, { type Transporter } from 'nodemailer';
import { getEnv } from '@/server/env';
import { logger } from '@/server/lib/logger';
import type { ChannelMessage, ChannelResult, NotificationChannel } from './channel';

/** Quotes and line breaks in a name would break the header. */
const headerName = (name: string) => name.replace(/["\r\n<>]/g, ' ').trim();

let transporter: Transporter | undefined;

function getTransporter(): Transporter {
  const env = getEnv();
  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    // Port 465 speaks TLS from the first byte; the others upgrade with STARTTLS when offered.
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER && env.SMTP_PASSWORD ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 15_000,
  });
  return transporter;
}

/** Sends through the SMTP server named in the environment. A failure is reported, never thrown. */
export const EmailChannel: NotificationChannel = {
  key: 'email',
  async send(message: ChannelMessage): Promise<ChannelResult> {
    try {
      await getTransporter().sendMail({
        from: { name: headerName(message.fromName), address: getEnv().SMTP_FROM },
        to: message.to,
        replyTo: message.replyTo,
        subject: message.subject.replace(/[\r\n]+/g, ' '),
        text: message.text,
        html: message.html,
        signal: AbortSignal.timeout(20_000),
      });
      return { status: 'sent', provider: 'smtp' };
    } catch (error) {
      // The logger redacts addresses; the message may carry one.
      logger.warn('email not sent', { error });
      return { status: 'failed', provider: 'smtp' };
    }
  },
};

/**
 * Logs in to the mail server without sending anything, for the platform's System status page. A server
 * named in the settings can still refuse the login (a blocked IP, a changed key), so "set" is not "working".
 */
export async function verifyMailServer(): Promise<boolean> {
  if (!getEnv().SMTP_HOST) return false;
  try {
    await getTransporter().verify();
    return true;
  } catch (error) {
    logger.warn('mail server check failed', { error });
    return false;
  }
}
