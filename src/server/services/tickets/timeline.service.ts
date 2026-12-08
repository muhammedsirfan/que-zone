import { eq } from 'drizzle-orm';
import { memberships } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { listNotes } from '@/server/services/notes';
import { assertCanOnTicket, type ActorContext } from '@/server/services/permissions';
import { listPhotos } from '@/server/services/photos';
import { listHistory, type HistoryEntry } from '@/server/services/workflow';
import { STRINGS } from '@/shared/strings/en';

export interface TimelineEntry {
  id: string;
  type: HistoryEntry['event'] | 'unassigned' | 'noteAdded' | 'noteCorrected' | 'photoAdded';
  at: Date;
  actorName: string | null;
  /** Stage, technician or hold reason named by the entry. */
  detail: string | null;
  reason: string | null;
}

// Rows written by one action share a timestamp; this keeps them in the order they happened.
const ORDER = ['created', 'stage_changed', 'closed', 'reopened'];

/** History, notes and photos in one list, oldest first. Stage records join in M5. */
export async function getTimeline(actor: ActorContext, ticketId: string): Promise<TimelineEntry[]> {
  await assertCanOnTicket(actor, 'ticket.read', ticketId);
  const staff = await withActor(actor, (tx) =>
    tx
      .select({ userId: memberships.userId, name: memberships.displayName })
      .from(memberships)
      .where(eq(memberships.businessId, actor.businessId)),
  );
  const nameOf = (userId: string | null) => staff.find((s) => s.userId === userId)?.name ?? null;
  const history = await listHistory(actor, ticketId);
  const notes = await listNotes(actor, ticketId);
  const photos = await listPhotos(actor, ticketId);

  const fromHistory = (h: HistoryEntry): TimelineEntry => {
    const data = h.data as { technicianId?: string | null; holdReason?: keyof typeof STRINGS.holdReason };
    const base = { id: h.id, at: h.occurredAt, actorName: nameOf(h.actorUserId), reason: h.reason };
    if (h.event === 'assigned') {
      return data.technicianId
        ? { ...base, type: 'assigned', detail: nameOf(data.technicianId) }
        : { ...base, type: 'unassigned', detail: null };
    }
    if (h.event === 'hold_set') {
      return {
        ...base,
        type: 'hold_set',
        detail: data.holdReason ? STRINGS.holdReason[data.holdReason] : null,
      };
    }
    return { ...base, type: h.event, detail: h.stageName };
  };

  const plain = { detail: null, reason: null };
  const entries: TimelineEntry[] = [
    ...history.map(fromHistory),
    ...notes.flatMap((note) =>
      // Only the author can correct, so every version has the same author.
      [note, ...note.previous].reverse().map((version, index) => ({
        ...plain,
        id: version.id,
        type: index === 0 ? ('noteAdded' as const) : ('noteCorrected' as const),
        at: version.createdAt,
        actorName: note.authorName,
      })),
    ),
    ...photos.map((p) => ({
      ...plain,
      id: p.id,
      type: 'photoAdded' as const,
      at: p.createdAt,
      actorName: nameOf(p.createdBy),
    })),
  ];
  return entries.sort(
    (a, b) => a.at.getTime() - b.at.getTime() || ORDER.indexOf(a.type) - ORDER.indexOf(b.type),
  );
}
