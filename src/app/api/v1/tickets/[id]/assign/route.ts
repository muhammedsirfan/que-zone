import { assignTechnician } from '@/server/services/tickets';
import { readBody, respond } from '../../../respond';

export async function POST(request: Request, { params }: RouteContext<'/api/v1/tickets/[id]/assign'>) {
  const { id } = await params;
  return respond(async (actor) => {
    await assignTechnician(actor, { ...(await readBody(request)), ticketId: id });
    return null;
  });
}
