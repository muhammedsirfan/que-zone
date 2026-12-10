import type { ChannelResult, NotificationChannel } from './channel';

/** Sends nothing. Used when no SMTP server is set up: the log still records that a message was due. */
export const LogChannel: NotificationChannel = {
  key: 'email',
  send: async (): Promise<ChannelResult> => ({ status: 'logged', provider: 'log' }),
};

/** Not connected yet (spec §6.8): every send is reported as failed so nobody believes it went out. */
const notConnected = (key: 'sms' | 'whatsapp'): NotificationChannel => ({
  key,
  send: async (): Promise<ChannelResult> => ({ status: 'failed', provider: key }),
});

export const SmsChannel = notConnected('sms');
export const WhatsAppChannel = notConnected('whatsapp');
