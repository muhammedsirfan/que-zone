import { transition } from '@/server/services/workflow';
import { toAppState } from '../../../app-shapes';
import { readBody, respond } from '../../../respond';

export async function POST(request: Request, { params }: RouteContext<'/api/v1/tickets/[id]/transition'>) {
  const { id } = await params;
  return respond(async (actor) => {
    const result = await transition(actor, { ...(await readBody(request)), ticketId: id });
    return toAppState(result.ticket);
  });
}
