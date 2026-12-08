/** Reading and writing the engine-owned ticket columns (PLAN D9). Only this module sets them. */
import { and, eq, isNull, sql } from 'drizzle-orm';
import { tickets, workflowStages } from '@/server/db/schema';
import type { Tx } from '@/server/db/with-actor';
import { ConflictError, NotFoundError } from '@/server/lib/errors';
import type { ActorContext, Resource } from '@/server/services/permissions';
import { STRINGS } from '@/shared/strings/en';

export type TicketRow = typeof tickets.$inferSelect;
export type StageRow = typeof workflowStages.$inferSelect;

export interface TicketState {
  id: string;
  stageKey: string;
  version: number;
  onHold: boolean;
  resolution: TicketRow['resolution'];
  closedAt: Date | null;
}

export const ticketResource = (ticket: TicketRow): Resource => ({
  type: 'ticket',
  assignedTechnicianId: ticket.assignedTechnicianId,
});

/** Reads the ticket and its stage. With `lock`, other writers wait until this transaction ends. */
export async function loadTicket(
  tx: Tx,
  actor: ActorContext,
  ticketId: string,
  options: { lock?: boolean } = {},
): Promise<{ ticket: TicketRow; stage: StageRow }> {
  const query = tx
    .select()
    .from(tickets)
    .where(
      and(eq(tickets.id, ticketId), eq(tickets.businessId, actor.businessId), isNull(tickets.deletedAt)),
    );
  const [ticket] = options.lock ? await query.for('update') : await query;
  if (!ticket) throw new NotFoundError();
  const [stage] = await tx.select().from(workflowStages).where(eq(workflowStages.id, ticket.stageId));
  if (!stage) throw new NotFoundError();
  return { ticket, stage };
}

export function stale(): ConflictError {
  return new ConflictError('QZ_STALE', STRINGS.errors.QZ_STALE);
}

type EngineColumns = Partial<
  Pick<
    typeof tickets.$inferInsert,
    'stageId' | 'onHold' | 'holdReason' | 'holdNote' | 'holdSince' | 'resolution' | 'closedAt'
  >
>;

/** The database trigger refuses these columns unless the flag is on, so it is on for one statement. */
export async function writeEngineColumns(tx: Tx, ticket: TicketRow, values: EngineColumns) {
  await tx.execute(sql`select set_config('qz.engine', 'on', true)`);
  const [row] = await tx
    .update(tickets)
    .set({ ...values, version: ticket.version + 1 })
    .where(eq(tickets.id, ticket.id))
    .returning();
  await tx.execute(sql`select set_config('qz.engine', 'off', true)`);
  if (!row) throw new NotFoundError();
  return row;
}

export const toState = (ticket: TicketRow, stageKey: string): TicketState => ({
  id: ticket.id,
  stageKey,
  version: ticket.version,
  onHold: ticket.onHold,
  resolution: ticket.resolution,
  closedAt: ticket.closedAt,
});
