'use server';

import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { getBell, markSeen, unreadCount } from '@/server/services/alerts';

/** The bell opened (Q161): the newest alerts, then everything counts as seen. */
export async function openBellAction() {
  const actor = await getActorContext();
  return toActionResult(async () => {
    const bell = await getBell(actor);
    await markSeen(actor);
    return bell;
  });
}

/** The badge's number, asked again every minute while the page is open. */
export async function unreadAlertsAction() {
  const actor = await getActorContext();
  return toActionResult(() => unreadCount(actor));
}
