import { getTimeline } from '@/server/services/tickets';
import { toAppTimeline } from '../../../app-shapes';
import { respond } from '../../../respond';

export async function GET(_request: Request, { params }: RouteContext<'/api/v1/tickets/[id]/timeline'>) {
  const { id } = await params;
  return respond(async (actor) => toAppTimeline(await getTimeline(actor, id)));
}
