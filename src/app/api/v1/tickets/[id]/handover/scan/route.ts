import { scanHandoverItem } from '@/server/services/records';
import { listItems } from '@/server/services/tickets';
import { itemName } from '../../../../app-shapes';
import { readBody, respond } from '../../../../respond';

/** Ticks the next item of this ticket; answers its name, or `alreadyDone` when every item was ticked. */
export async function POST(request: Request, { params }: RouteContext<'/api/v1/tickets/[id]/handover/scan'>) {
  const { id } = await params;
  return respond(async (actor) => {
    const { itemId } = await scanHandoverItem(actor, { ...(await readBody(request)), ticketId: id });
    if (!itemId) return { name: '', alreadyDone: true };
    const item = (await listItems(actor, id)).find((i) => i.id === itemId);
    return { name: item ? itemName(item) : '', alreadyDone: false };
  });
}
