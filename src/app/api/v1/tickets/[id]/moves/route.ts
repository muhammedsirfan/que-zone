import { getAvailableTransitions } from '@/server/services/workflow';
import { respond } from '../../../respond';

export async function GET(_request: Request, { params }: RouteContext<'/api/v1/tickets/[id]/moves'>) {
  const { id } = await params;
  return respond((actor) => getAvailableTransitions(actor, id));
}
