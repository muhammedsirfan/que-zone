import { notificationLog } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { redact } from '@/server/lib/redact';
import type { ActorContext } from '@/server/services/permissions';

export interface OutboundMessage {
  channel: string;
  customerId: string;
  templateKey: string;
  vars: Record<string, string>;
}
export interface SendResult {
  status: 'logged' | 'sent' | 'failed';
  provider: string;
}
export interface NotificationProvider {
  send(message: OutboundMessage): Promise<SendResult>;
}

/** Sends nothing. The MVP only records that a message would have gone out. */
export const StubLogProvider: NotificationProvider = {
  send: async () => ({ status: 'logged', provider: 'stub' }),
};

export async function notify(
  actor: ActorContext,
  message: OutboundMessage,
  provider: NotificationProvider = StubLogProvider,
): Promise<SendResult> {
  const result = await provider.send(message);
  await withActor(actor, async (tx) => {
    // No RETURNING: most actors may write this log but not read it.
    await tx.insert(notificationLog).values({
      businessId: actor.businessId,
      channel: message.channel,
      templateKey: message.templateKey,
      recipientCustomerId: message.customerId,
      status: result.status,
      provider: result.provider,
      payloadRedacted: redact(message.vars) as Record<string, string>,
    });
  });
  return result;
}
