import { quickSearch } from '@/server/services/search';
import { readBody, respond } from '../respond';

/** A POST, so a phone number typed in the search never lands in an address (Q125). */
export async function POST(request: Request) {
  return respond(async (actor) => quickSearch(actor, String((await readBody(request)).q ?? '')));
}
