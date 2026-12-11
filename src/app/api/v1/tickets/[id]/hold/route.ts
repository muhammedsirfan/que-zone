import { releaseHold, setHold } from '@/server/services/workflow';
import { readBody, respond } from '../../../respond';

export async function POST(request: Request, { params }: RouteContext<'/api/v1/tickets/[id]/hold'>) {
  const { id } = await params;
  return respond(async (actor) => {
    await setHold(actor, { ...(await readBody(request)), ticketId: id });
    return null;
  });
}

export async function DELETE(request: Request, { params }: RouteContext<'/api/v1/tickets/[id]/hold'>) {
  const { id } = await params;
  return respond(async (actor) => {
    await releaseHold(actor, { ...(await readBody(request)), ticketId: id });
    return null;
  });
}
