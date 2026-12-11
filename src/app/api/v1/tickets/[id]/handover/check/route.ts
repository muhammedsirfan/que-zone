import { setHandoverCheck } from '@/server/services/records';
import { readBody, respond } from '../../../../respond';

export async function POST(
  request: Request,
  { params }: RouteContext<'/api/v1/tickets/[id]/handover/check'>,
) {
  const { id } = await params;
  return respond(async (actor) => {
    await setHandoverCheck(actor, { ...(await readBody(request)), ticketId: id });
    return null;
  });
}
