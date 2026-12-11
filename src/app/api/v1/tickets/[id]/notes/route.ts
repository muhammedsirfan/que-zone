import { NotFoundError } from '@/server/lib/errors';
import { addNote, listNotes } from '@/server/services/notes';
import { toAppNotes } from '../../../app-shapes';
import { readBody, respond } from '../../../respond';

export async function GET(_request: Request, { params }: RouteContext<'/api/v1/tickets/[id]/notes'>) {
  const { id } = await params;
  return respond(async (actor) => toAppNotes(await listNotes(actor, id)));
}

export async function POST(request: Request, { params }: RouteContext<'/api/v1/tickets/[id]/notes'>) {
  const { id } = await params;
  return respond(async (actor) => {
    const added = await addNote(actor, { ...(await readBody(request)), ticketId: id });
    const note = toAppNotes(await listNotes(actor, id)).find((n) => n.id === added.id);
    if (!note) throw new NotFoundError();
    return note;
  });
}
