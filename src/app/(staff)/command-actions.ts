'use server';

import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { quickSearch } from '@/server/services/search';

/** The command bar's search (Q125). A POST, so a phone number typed here never lands in an address. */
export async function commandSearchAction(q: string) {
  const actor = await getActorContext();
  return toActionResult(() => quickSearch(actor, q));
}
