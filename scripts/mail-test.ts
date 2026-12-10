/**
 * Checks the outgoing email settings: logs in to the SMTP server and, with --to, sends one test message.
 * Prints the server's answer, never a password or key.
 *   pnpm mail:test                      (log in only)
 *   pnpm mail:test --to you@example.com (log in and send)
 */
import './load-env';
import nodemailer from 'nodemailer';
import { getEnv } from '@/server/env';
import { args, run } from './cli';

interface SmtpError {
  code?: string;
  responseCode?: number;
  response?: string;
}

/** What to try for each answer Brevo (and most SMTP servers) give. */
function hint(error: SmtpError): string {
  const code = error.responseCode;
  // Brevo's "Authorized IPs" list: the login is right, but this computer's address is not on it.
  if (code === 525 || /unauthori[sz]ed ip/i.test(error.response ?? '')) {
    return [
      "Brevo refused this computer's internet address (the login itself is fine).",
      'In Brevo, open Security, then Authorized IPs: add the address Brevo shows as blocked,',
      "or turn the IP check off. A home connection's address can change, which stops mail without warning.",
    ].join('\n');
  }
  if (error.code === 'EAUTH' || code === 535 || code === 454) {
    return [
      'The server refused the login. In Brevo, open SMTP & API, then the SMTP tab:',
      '  SMTP_USER     = the "Login" shown there (it ends in @smtp-brevo.com), not your own email',
      '  SMTP_PASSWORD = an SMTP key made on that tab (starts with "xsmtpsib-"), not the API key ("xkeysib-")',
      'A new Brevo account may also need its transactional email activated (Brevo asks for this once).',
    ].join('\n');
  }
  if (error.code === 'ETIMEDOUT' || error.code === 'ECONNECTION' || error.code === 'ESOCKET') {
    return 'Could not reach the server. Check SMTP_HOST and SMTP_PORT (587), and that the network allows SMTP.';
  }
  if (code === 550 || code === 553 || code === 554) {
    return 'The server refused the sender or the address. SMTP_FROM must be a sender verified in Brevo (Senders).';
  }
  return 'See the server answer above.';
}

run(async () => {
  const { to } = args(['to']);
  const env = getEnv();
  if (!env.SMTP_HOST)
    throw new Error('SMTP_HOST is empty: emails are only written to the log. See .env.example.');
  process.stdout.write(`Server ${env.SMTP_HOST}:${env.SMTP_PORT}, sender ${env.SMTP_FROM}\n`);
  process.stdout.write(
    `Login ${env.SMTP_USER ? 'set' : 'NOT set'}, password ${env.SMTP_PASSWORD ? 'set' : 'NOT set'}\n`,
  );

  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER && env.SMTP_PASSWORD ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
  });
  try {
    await transport.verify();
    process.stdout.write('Login: OK\n');
    if (!to) {
      process.stdout.write('No message sent. Add --to <address> to send one.\n');
      return;
    }
    const info = await transport.sendMail({
      from: { name: 'Cue Zone test', address: env.SMTP_FROM },
      to,
      subject: 'Cue Zone: test email',
      text: 'This is a test email from Cue Zone. If you can read it, outgoing email works.',
    });
    process.stdout.write(`Sent. Server answer: ${info.response}\n`);
    process.stdout.write(
      'Check the inbox and the spam folder; a Gmail sender sent through Brevo often lands in spam.\n',
    );
  } catch (raw) {
    const error = raw as SmtpError;
    process.stdout.write(`Failed: ${error.code ?? ''} ${error.response ?? String(raw)}\n${hint(error)}\n`);
    process.exitCode = 1;
  } finally {
    transport.close();
  }
});
