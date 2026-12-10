import { randomUUID } from 'node:crypto';
import { and, asc, eq } from 'drizzle-orm';
import { memberships, notes } from '@/server/db/schema';
import { withActor, type Tx } from '@/server/db/with-actor';
import { isUniqueViolation } from '@/server/lib/db-errors';
import { ConflictError, ForbiddenError, NotFoundError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import {
  actorTypeOf,
  assertCan,
  assertCanOnTicket,
  can,
  type ActorContext,
} from '@/server/services/permissions';
import { AddNoteSchema, CorrectNoteSchema } from '@/shared/schemas/notes';
import { STRINGS } from '@/shared/strings/en';

export interface NoteVersion {
  id: string;
  body: string;
  createdAt: Date;
}

export interface Note extends NoteVersion {
  isInternal: boolean;
  authorUserId: string | null;
  authorName: string | null;
  /** Earlier versions, newest first. */
  previous: NoteVersion[];
}

export async function addNote(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const input = AddNoteSchema.parse(raw);
  await assertCanOnTicket(actor, 'note.create', input.ticketId);
  return withActor(actor, async (tx) => {
    const [row] = await tx
      .insert(notes)
      .values({
        ...input,
        businessId: actor.businessId,
        authorType: actorTypeOf(actor),
        authorUserId: actor.userId,
      })
      .returning({ id: notes.id });
    if (!row) throw new Error('Insert returned no row');
    // The note itself is append-only, so the log does not repeat its text.
    await audit.record(tx, actor, 'note.add', 'ticket', input.ticketId, undefined, { noteId: row.id });
    await events.emit(tx, actor, 'note.added', 'ticket', input.ticketId, { noteId: row.id });
    return row;
  });
}

/**
 * A note from the voice agent (Q113): always internal, inside the agent service's transaction, because the
 * agent has no user to open a scope with. The caller has checked `agent.note` and the ticket's business.
 */
export async function recordAgentNote(
  tx: Tx,
  actor: ActorContext,
  input: { ticketId: string; body: string; keyId: string | null },
): Promise<void> {
  assertCan(actor, 'agent.note');
  // No RETURNING: the agent has no read policy to satisfy.
  const id = randomUUID();
  await tx.insert(notes).values({
    id,
    businessId: actor.businessId,
    ticketId: input.ticketId,
    body: input.body,
    isInternal: true,
    authorType: actorTypeOf(actor),
    authorUserId: null,
  });
  await audit.record(tx, actor, 'note.add', 'ticket', input.ticketId, undefined, {
    noteId: id,
    keyId: input.keyId,
  });
  await events.emit(tx, actor, 'note.added', 'ticket', input.ticketId, { noteId: id });
}

/** A correction is a new row that supersedes the old one. Only the author may correct (PLAN Q31). */
export async function correctNote(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const input = CorrectNoteSchema.parse(raw);
  return withActor(actor, async (tx) => {
    const [original] = await tx
      .select()
      .from(notes)
      .where(and(eq(notes.id, input.noteId), eq(notes.businessId, actor.businessId)));
    if (!original) throw new NotFoundError();
    await assertCanOnTicket(actor, 'note.create', original.ticketId);
    if (original.authorUserId !== actor.userId) {
      throw new ForbiddenError('QZ_NOT_AUTHOR', STRINGS.errors.QZ_NOT_AUTHOR);
    }
    const [row] = await tx
      .insert(notes)
      .values({
        businessId: actor.businessId,
        ticketId: original.ticketId,
        body: input.body,
        isInternal: original.isInternal,
        authorType: actorTypeOf(actor),
        authorUserId: actor.userId,
        supersedesId: original.id,
      })
      .returning({ id: notes.id })
      .catch((error: unknown) => {
        if (isUniqueViolation(error, 'notes_one_correction')) {
          throw new ConflictError('QZ_SUPERSEDED', STRINGS.errors.QZ_SUPERSEDED);
        }
        throw error;
      });
    if (!row) throw new Error('Insert returned no row');
    const ids = { noteId: row.id, supersedesId: original.id };
    await audit.record(tx, actor, 'note.correct', 'ticket', original.ticketId, undefined, ids);
    await events.emit(tx, actor, 'note.corrected', 'ticket', original.ticketId, ids);
    return row;
  });
}

/** Current versions, oldest first, each with its earlier versions. */
export async function listNotes(
  actor: ActorContext,
  ticketId: string,
  options: { includeInternal?: boolean } = {},
): Promise<Note[]> {
  const resource = await assertCanOnTicket(actor, 'ticket.read', ticketId);
  const internal = (options.includeInternal ?? true) && can(actor, 'note.read_internal', resource);
  const rows = await withActor(actor, (tx) =>
    tx
      .select({ note: notes, authorName: memberships.displayName })
      .from(notes)
      .leftJoin(
        memberships,
        and(eq(memberships.userId, notes.authorUserId), eq(memberships.businessId, notes.businessId)),
      )
      .where(and(eq(notes.businessId, actor.businessId), eq(notes.ticketId, ticketId)))
      .orderBy(asc(notes.createdAt)),
  );
  const byId = new Map(rows.map((r) => [r.note.id, r.note]));
  const superseded = new Set(rows.map((r) => r.note.supersedesId));

  return rows
    .filter((r) => !superseded.has(r.note.id) && (internal || !r.note.isInternal))
    .map(({ note, authorName }) => {
      const previous: NoteVersion[] = [];
      let olderId = note.supersedesId;
      while (olderId) {
        const older = byId.get(olderId);
        if (!older) break;
        previous.push({ id: older.id, body: older.body, createdAt: older.createdAt });
        olderId = older.supersedesId;
      }
      return {
        id: note.id,
        body: note.body,
        isInternal: note.isInternal,
        authorUserId: note.authorUserId,
        authorName,
        createdAt: note.createdAt,
        previous,
      };
    });
}
