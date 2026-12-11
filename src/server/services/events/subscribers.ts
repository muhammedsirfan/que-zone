import { subscribe } from './dispatch.service';

/**
 * The one place where modules react to events (PLAN §9). Register handlers here with `subscribe`, without
 * editing the module that emits. The notifications module is loaded on first use, because it depends on
 * modules that themselves emit events.
 */
export function registerSubscribers(): void {
  for (const type of [
    'ticket.created',
    'ticket.stage_changed',
    'callback.requested',
    'customer.message',
    'estimate.approved',
    'estimate.rejected',
  ]) {
    subscribe(type, async (event) => {
      const { handleEvent } = await import('@/server/services/notifications');
      await handleEvent(event);
    });
  }
  // The staff bell (Q161): what a customer did, for the people who can read the ticket.
  for (const type of ['estimate.approved', 'estimate.rejected', 'callback.requested', 'customer.message']) {
    subscribe(type, async (event) => {
      const { recordFromEvent } = await import('@/server/services/alerts');
      await recordFromEvent(event);
    });
  }
}
