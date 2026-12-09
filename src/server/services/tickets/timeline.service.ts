import { eq } from 'drizzle-orm';
import { memberships } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { listNotes } from '@/server/services/notes';
import { assertCanOnTicket, type ActorContext } from '@/server/services/permissions';
import { listPhotos } from '@/server/services/photos';
import { listRecords, type TicketRecords } from '@/server/services/records';
import { listHistory, type HistoryEntry } from '@/server/services/workflow';
import { formatMoney } from '@/shared/domain/money';
import { STRINGS } from '@/shared/strings/en';

export interface TimelineEntry {
  id: string;
  type:
    | HistoryEntry['event']
    | 'unassigned'
    | 'noteAdded'
    | 'noteCorrected'
    | 'photoAdded'
    | 'inspectionRecorded'
    | 'inspectionCorrected'
    | 'estimateRecorded'
    | 'estimateCorrected'
    | 'approved'
    | 'rejected'
    | 'repairRecorded'
    | 'repairCorrected'
    | 'testPassed'
    | 'testFailed'
    | 'handedOver';
  at: Date;
  actorName: string | null;
  /** Stage, technician or hold reason named by the entry. */
  detail: string | null;
  reason: string | null;
}

const all = <R>({ current, previous }: { current: R | null; previous: R[] }) =>
  current ? [current, ...previous] : previous;

const versions = <R>(chains: { current: R; previous: R[] }[]) => chains.flatMap(all);

function fromRecords(records: TicketRecords): TimelineEntry[] {
  const { inspection, estimate, approval, repair, test, handover } = records;
  const of = (row: { id: string; createdAt: Date; byName: string | null }) => ({
    id: row.id,
    at: row.createdAt,
    actorName: row.byName,
  });
  return [
    ...all(inspection).map((r) => ({
      ...of(r),
      type: r.supersedesId ? ('inspectionCorrected' as const) : ('inspectionRecorded' as const),
      detail: null,
      reason: r.findings,
    })),
    ...all(estimate).map((r) => ({
      ...of(r),
      type: r.supersedesId ? ('estimateCorrected' as const) : ('estimateRecorded' as const),
      detail: formatMoney(r.amountMinor, r.currency),
      reason: r.notes,
    })),
    // A corrected decision reads the same way: the latest line says what the customer decided.
    ...all(approval).map((r) => ({ ...of(r), type: r.decision, detail: r.decidedByName, reason: null })),
    ...versions(repair).map((r) => ({
      ...of(r),
      type: r.supersedesId ? ('repairCorrected' as const) : ('repairRecorded' as const),
      detail: null,
      reason: r.notes,
    })),
    ...versions(test).map((r) => ({
      ...of(r),
      type: r.outcome === 'passed' ? ('testPassed' as const) : ('testFailed' as const),
      detail: null,
      reason: r.notes,
    })),
    ...versions(handover).map((r) => ({
      ...of(r),
      type: 'handedOver' as const,
      detail: r.collectedByName,
      reason: r.notes,
    })),
  ];
}

// Rows written by one action share a timestamp; this keeps them in the order they happened.
// Records are not listed, so they come before the stage move made with them.
const ORDER = ['created', 'stage_changed', 'closed', 'reopened'];

/** History, records, notes and photos in one list, oldest first. */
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
  const records = await listRecords(actor, ticketId);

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
    ...fromRecords(records),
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
