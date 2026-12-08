'use server';

import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { findByPhone } from '@/server/services/customers';
import { createTicket, listTickets } from '@/server/services/tickets';

export async function lookupCustomerAction(phone: string) {
  const actor = await getActorContext();
  return toActionResult(async () => {
    const customer = await findByPhone(actor, String(phone));
    if (!customer) return null;
    const tickets = await listTickets(actor, { customerId: customer.id });
    return {
      id: customer.id,
      fullName: customer.fullName,
      tickets: tickets.slice(0, 5).map((t) => ({ id: t.id, label: `${t.ticketNumber} · ${t.itemType}` })),
    };
  });
}

export async function createTicketAction(input: unknown) {
  const actor = await getActorContext();
  return toActionResult(() => createTicket(actor, input));
}
