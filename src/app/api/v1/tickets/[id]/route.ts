import { getTicket } from '@/server/services/tickets';
import { respond } from '../../respond';

export async function GET(_request: Request, { params }: RouteContext<'/api/v1/tickets/[id]'>) {
  const { id } = await params;
  return respond((actor) => getTicket(actor, id));
}
