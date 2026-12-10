/** A message ready to go out, whatever the channel. The text parts are already filled in. */
export interface ChannelMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** The business's name, shown as the sender's name. */
  fromName: string;
  replyTo?: string;
}

export interface ChannelResult {
  status: 'sent' | 'logged' | 'failed';
  /** Which implementation answered, for the log: `smtp`, `log`, `sms`, `whatsapp`. */
  provider: string;
}

/** Where a customer message can go (spec §6.8). Email is built; SMS and WhatsApp are not connected yet. */
export interface NotificationChannel {
  key: 'email' | 'sms' | 'whatsapp';
  send(message: ChannelMessage): Promise<ChannelResult>;
}
