export { EmailChannel, verifyMailServer } from './email-channel';
export { LogChannel, SmsChannel, WhatsAppChannel } from './log-channel';
export { handleEvent, sendTrackingLink, type DeliveryOutcome } from './deliver.service';
export { renderEmail, TEMPLATE_KEYS, type TemplateInput, type TemplateKey } from './templates';
export type { ChannelMessage, ChannelResult, NotificationChannel } from './channel';
export {
  notify,
  StubLogProvider,
  type NotificationProvider,
  type OutboundMessage,
  type SendResult,
} from './notifications.service';
export { renderWelcome, sendWelcome, type WelcomeInput } from './welcome';
