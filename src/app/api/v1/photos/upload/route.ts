import { requestUpload } from '@/server/services/photos';
import { readBody, respond } from '../../respond';

/** Step 1 of a photo: a signed address the phone uploads the file to. */
export async function POST(request: Request) {
  return respond(async (actor) => {
    const { path, uploadUrl, token } = await requestUpload(actor, await readBody(request));
    return { path, signedUrl: uploadUrl, token };
  });
}
