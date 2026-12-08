import { and, eq } from 'drizzle-orm';
import { memberships, ticketHistory } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { listNotes } from '@/server/services/notes';
import { assertCanOnTicket, type ActorContext } from '@/server/services/permissions';
import { listPhotos } from '@/server/services/photos';

export interface TimelineEntry {
  id: string;
  type: 'created' | 'noteAdded' | 'noteCorrected' | 'photoAdded' | 'other';
  at: Date;
  actorName: string | null;
}

/** History, notes and photos in one list, oldest first. Stage records join in M5. */
export async function getTimeline(actor: ActorContext, ticketId: string): Promise<TimelineEntry[]> {
  await assertCanOnTicket(actor, 'ticket.read', ticketId);
  const { history, staff } = await withActor(actor, async (tx) => ({
    history: await tx
      .select()
      .from(ticketHistory)
      .where(and(eq(ticketHistory.businessId, actor.businessId), eq(ticketHistory.ticketId, ticketId))),
    staff: await tx
      .select({ userId: memberships.userId, name: memberships.displayName })
      .from(memberships)
      .where(eq(memberships.businessId, actor.businessId)),
  }));
  const nameOf = (userId: string | null) => staff.find((s) => s.userId === userId)?.name ?? null;
  const notes = await listNotes(actor, ticketId);
  const photos = await listPhotos(actor, ticketId);

  const entries: TimelineEntry[] = [
    ...history.map((h) => ({
      id: h.id,
      type: h.event === 'created' ? ('created' as const) : ('other' as const),
      at: h.occurredAt,
      actorName: nameOf(h.actorUserId),
    })),
    ...notes.flatMap((note) =>
      // Only the author can correct, so every version has the same author.
      [note, ...note.previous].reverse().map((version, index) => ({
        id: version.id,
        type: index === 0 ? ('noteAdded' as const) : ('noteCorrected' as const),
        at: version.createdAt,
        actorName: note.authorName,
      })),
    ),
    ...photos.map((p) => ({
      id: p.id,
      type: 'photoAdded' as const,
      at: p.createdAt,
      actorName: nameOf(p.createdBy),
    })),
  ];
  return entries.sort((a, b) => a.at.getTime() - b.at.getTime());
}
