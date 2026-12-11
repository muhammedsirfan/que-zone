import { findByPhone } from '@/server/services/customers';
import { listTickets } from '@/server/services/tickets';
import { readBody, respond } from '../../respond';

/**
 * A POST with the number in the body (Q43). Like the web intake lookup; only the last four digits of the
 * number come back.
 */
export async function POST(request: Request) {
  return respond(async (actor) => {
    const customer = await findByPhone(actor, String((await readBody(request)).phone ?? ''));
    if (!customer) return null;
    const tickets = await listTickets(actor, { customerId: customer.id });
    return {
      id: customer.id,
      fullName: customer.fullName,
      phoneEnd: customer.phone.slice(-4),
      earlierTickets: tickets
        .slice(0, 5)
        .map((t) => ({ id: t.id, ticketNumber: t.ticketNumber, stageName: t.stageName })),
    };
  });
}
