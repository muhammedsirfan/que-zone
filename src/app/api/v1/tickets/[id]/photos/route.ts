import { listPhotos } from '@/server/services/photos';
import { toAppPhoto } from '../../../app-shapes';
import { respond } from '../../../respond';

export async function GET(_request: Request, { params }: RouteContext<'/api/v1/tickets/[id]/photos'>) {
  const { id } = await params;
  return respond(async (actor) => (await listPhotos(actor, id)).map(toAppPhoto));
}
