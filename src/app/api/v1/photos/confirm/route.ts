import { NotFoundError } from '@/server/lib/errors';
import { confirmUpload, getSignature, listPhotos } from '@/server/services/photos';
import { toAppPhoto } from '../../app-shapes';
import { readBody, respond } from '../../respond';

/** Step 2: the server checks the stored file and records it; answers the photo as the phone shows it. */
export async function POST(request: Request) {
  return respond(async (actor) => {
    const body = await readBody(request);
    const { id } = await confirmUpload(actor, body);
    const ticketId = String(body.ticketId);
    const photo =
      body.kind === 'signature'
        ? await getSignature(actor, ticketId)
        : (await listPhotos(actor, ticketId)).find((p) => p.id === id);
    if (!photo) throw new NotFoundError();
    return toAppPhoto(photo);
  });
}
