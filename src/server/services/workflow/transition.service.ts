import { and, eq } from 'drizzle-orm';
import { ticketHistory, workflowStages, workflowTransitions } from '@/server/db/schema';
import { currentTx, withActor, type Tx } from '@/server/db/with-actor';
import { ConflictError, ForbiddenError, ValidationError, WorkflowError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import { assertCan, can, scopeOf, type ActorContext } from '@/server/services/permissions';
import { TransitionSchema } from '@/shared/schemas/workflow';
import { STRINGS } from '@/shared/strings/en';
import { GUARD_PARAMS } from './guard-keys';
import { runGuards, type GuardFailure } from './guards';
import { writeHistory } from './history.service';
import {
  loadTicket,
  stale,
  ticketResource,
  toState,
  writeEngineColumns,
  type TicketRow,
  type TicketState,
} from './ticket-state';

export interface TransitionResult {
  ticket: TicketState;
  historyId: string;
  replayed: boolean;
}

export interface AvailableTransition {
  transitionId: string;
  toStageKey: string;
  label: string;
  kind: 'forward' | 'back' | 'cancel' | 'reopen';
  requiresReason: boolean;
  /** The decision or test result this move needs, so those forms can offer the matching moves. */
  needs: 'approved' | 'rejected' | 'passed' | 'failed' | null;
  enabled: boolean;
  blockedBy: GuardFailure[];
}

type TransitionRow = typeof workflowTransitions.$inferSelect;

const roleAllowed = (actor: ActorContext, transition: TransitionRow) =>
  transition.allowedRoleKeys.some((role) => actor.roleKeys.includes(role));

function resultNeeded(edge: TransitionRow): AvailableTransition['needs'] {
  for (const { key, params } of edge.guards) {
    if (key === 'approval_is') return GUARD_PARAMS.approval_is.safeParse(params).data?.decision ?? null;
    if (key === 'latest_test_is') return GUARD_PARAMS.latest_test_is.safeParse(params).data?.outcome ?? null;
  }
  return null;
}

type ErrorKey = keyof typeof STRINGS.errors;
const refuse = (code: ErrorKey & `QZ_${string}`, details?: unknown) =>
  new WorkflowError(code, details, STRINGS.errors[code]);

/** A retried request with the same key gets the first result back and writes nothing. */
async function replay(
  tx: Tx,
  actor: ActorContext,
  key: string,
  ticket: TicketRow,
  stageKey: string,
): Promise<TransitionResult | null> {
  const [row] = await tx
    .select({ id: ticketHistory.id, ticketId: ticketHistory.ticketId })
    .from(ticketHistory)
    .where(and(eq(ticketHistory.businessId, actor.businessId), eq(ticketHistory.idempotencyKey, key)));
  if (!row) return null;
  if (row.ticketId !== ticket.id) throw new ConflictError();
  return { ticket: toState(ticket, stageKey), historyId: row.id, replayed: true };
}

export async function transition(actor: ActorContext, raw: unknown): Promise<TransitionResult> {
  const input = TransitionSchema.parse(raw);
  // A caller with its own transaction dispatches after its own commit.
  const joined = !!currentTx();

  const result = await withActor(actor, async (tx) => {
    const { ticket, stage } = await loadTicket(tx, actor, input.ticketId, { lock: true });
    assertCan(actor, 'ticket.transition', ticketResource(ticket));
    // Checked under the row lock, so two simultaneous taps cannot both pass.
    if (input.idempotencyKey) {
      const earlier = await replay(tx, actor, input.idempotencyKey, ticket, stage.key);
      if (earlier) return earlier;
    }
    if (
      stage.key !== input.expectedFromStageKey ||
      (input.expectedVersion !== undefined && input.expectedVersion !== ticket.version)
    ) {
      throw stale();
    }

    const [target] = await tx
      .select()
      .from(workflowStages)
      .where(
        and(eq(workflowStages.serviceTypeId, ticket.serviceTypeId), eq(workflowStages.key, input.toStageKey)),
      );
    const [edge] = target
      ? await tx
          .select()
          .from(workflowTransitions)
          .where(
            and(
              eq(workflowTransitions.serviceTypeId, ticket.serviceTypeId),
              eq(workflowTransitions.fromStageId, stage.id),
              eq(workflowTransitions.toStageId, target.id),
              eq(workflowTransitions.isActive, true),
            ),
          )
      : [];
    if (!target || !edge) throw refuse('QZ_ILLEGAL_TRANSITION');

    if (edge.kind === 'reopen') assertCan(actor, 'ticket.reopen', ticketResource(ticket));
    if (!roleAllowed(actor, edge)) {
      throw new ForbiddenError('QZ_ROLE_NOT_ALLOWED', STRINGS.errors.QZ_ROLE_NOT_ALLOWED);
    }
    if (ticket.closedAt && edge.kind !== 'reopen') throw refuse('QZ_TICKET_CLOSED');
    if (ticket.onHold && !edge.allowedWhileOnHold) throw refuse('QZ_ON_HOLD');
    if (edge.requiresReason && !input.reason) {
      throw new ValidationError(
        { reason: [STRINGS.errors.QZ_REASON_REQUIRED] },
        'QZ_REASON_REQUIRED',
        STRINGS.errors.QZ_REASON_REQUIRED,
      );
    }
    const failures = await runGuards({ tx, ticket }, edge.guards);
    if (failures.length) {
      throw new WorkflowError('QZ_GUARD_FAILED', { failures }, failures.map((f) => f.message).join(' '));
    }

    const updated = await writeEngineColumns(tx, ticket, {
      stageId: target.id,
      resolution: edge.kind === 'reopen' ? null : (edge.setsResolution ?? ticket.resolution),
      closedAt: target.closesOnEnter ? new Date() : edge.kind === 'reopen' ? null : ticket.closedAt,
      onHold: false,
      holdReason: null,
      holdNote: null,
      holdSince: null,
    });

    const base = {
      ticketId: ticket.id,
      fromStageId: stage.id,
      toStageId: target.id,
      transitionId: edge.id,
    };
    const historyId = await writeHistory(tx, actor, {
      ...base,
      event: 'stage_changed',
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
    });
    // The extra rows carry no idempotency key, so the unique index never collides.
    if (target.closesOnEnter) await writeHistory(tx, actor, { ...base, event: 'closed' });
    if (edge.kind === 'reopen') await writeHistory(tx, actor, { ...base, event: 'reopened' });

    await audit.record(
      tx,
      actor,
      'ticket.transition',
      'ticket',
      ticket.id,
      { stage: stage.key },
      { stage: target.key, reason: input.reason ?? null },
    );

    const payload = {
      ticketId: ticket.id,
      from: stage.key,
      to: target.key,
      transitionId: edge.id,
      ...(updated.resolution ? { resolution: updated.resolution } : {}),
    };
    await events.emit(tx, actor, 'ticket.stage_changed', 'ticket', ticket.id, payload);
    if (target.closesOnEnter) await events.emit(tx, actor, 'ticket.closed', 'ticket', ticket.id, payload);
    if (edge.kind === 'reopen') await events.emit(tx, actor, 'ticket.reopened', 'ticket', ticket.id, payload);

    return { ticket: toState(updated, target.key), historyId, replayed: false };
  });

  if (!joined && !result.replayed) await events.dispatchPending();
  return result;
}

/**
 * For the board: from each step, the steps this person's role may move an open ticket to (the graph only;
 * records and rules are still checked by `transition`). Keyed by step key, merged across service types.
 */
export async function listMoves(actor: ActorContext): Promise<Record<string, string[]>> {
  // A technician may move only their own tickets; the engine checks that per ticket.
  if (!scopeOf(actor, 'ticket.transition')) return {};
  return withActor(actor, async (tx) => {
    const rows = await tx
      .select({
        from: workflowStages.key,
        toStageId: workflowTransitions.toStageId,
        edge: workflowTransitions,
      })
      .from(workflowTransitions)
      .innerJoin(workflowStages, eq(workflowStages.id, workflowTransitions.fromStageId))
      .where(
        and(eq(workflowTransitions.businessId, actor.businessId), eq(workflowTransitions.isActive, true)),
      );
    const stages = await tx
      .select({ id: workflowStages.id, key: workflowStages.key })
      .from(workflowStages)
      .where(eq(workflowStages.businessId, actor.businessId));
    const keyOf = new Map(stages.map((s) => [s.id, s.key]));
    const moves: Record<string, Set<string>> = {};
    for (const { from, toStageId, edge } of rows) {
      if (edge.kind === 'reopen' || !roleAllowed(actor, edge)) continue;
      const to = keyOf.get(toStageId);
      if (to) (moves[from] ??= new Set()).add(to);
    }
    return Object.fromEntries(Object.entries(moves).map(([k, v]) => [k, [...v]]));
  });
}

/**
 * The moves this person could make from the current stage, with what still blocks each one. Moves their
 * role can never make are left out. The UI builds its buttons only from this.
 */
export async function getAvailableTransitions(
  actor: ActorContext,
  ticketId: string,
): Promise<AvailableTransition[]> {
  return withActor(actor, async (tx) => {
    const { ticket, stage } = await loadTicket(tx, actor, ticketId);
    const resource = ticketResource(ticket);
    if (!can(actor, 'ticket.transition', resource)) return [];

    const rows = await tx
      .select({ edge: workflowTransitions, toStageKey: workflowStages.key })
      .from(workflowTransitions)
      .innerJoin(workflowStages, eq(workflowStages.id, workflowTransitions.toStageId))
      .where(and(eq(workflowTransitions.fromStageId, stage.id), eq(workflowTransitions.isActive, true)))
      .orderBy(workflowStages.position);

    const result: AvailableTransition[] = [];
    for (const { edge, toStageKey } of rows) {
      if (!roleAllowed(actor, edge)) continue;
      if (
        edge.kind === 'reopen'
          ? !ticket.closedAt || !can(actor, 'ticket.reopen', resource)
          : !!ticket.closedAt
      ) {
        continue;
      }
      const blockedBy = [
        ...(ticket.onHold && !edge.allowedWhileOnHold
          ? [{ code: 'on_hold', message: STRINGS.guards.on_hold }]
          : []),
        ...(await runGuards({ tx, ticket }, edge.guards)),
      ];
      result.push({
        transitionId: edge.id,
        toStageKey,
        label: edge.label,
        kind: edge.kind,
        requiresReason: edge.requiresReason,
        needs: resultNeeded(edge),
        enabled: blockedBy.length === 0,
        blockedBy,
      });
    }
    return result;
  });
}
