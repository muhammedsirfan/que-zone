import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import {
  approvals,
  businesses,
  callbackRequests,
  customers,
  estimateLines,
  estimates,
  handovers,
  inspections,
  notes,
  repairEntries,
  testResults,
  ticketHistory,
  tickets,
  workflowStages,
} from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { withActor, withCustomerScope } from '@/server/db/with-actor';
import { NotFoundError, WorkflowError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import { assertCan, customerActor, type ActorContext } from '@/server/services/permissions';
import { getPublicStatus, resolveToken, type PublicTicketStatus } from '@/server/services/qr';
import { hit } from '@/server/services/ratelimit';
import { recordApproval } from '@/server/services/records';
import { getBusiness } from '@/server/services/tenancy';
import { isWebCallOpen } from '@/server/services/voice';
import { getAvailableTransitions } from '@/server/services/workflow';
import { formatDateTime, toZonedInput } from '@/shared/domain/dates';
import { formatMoney } from '@/shared/domain/money';
import {
  CallbackRequestSchema,
  CustomerMessageSchema,
  TrackingDecisionSchema,
} from '@/shared/schemas/tracking';
import { STRINGS } from '@/shared/strings/en';

/** The step a ticket must be at for the customer to decide. Records already pin approvals to it. */
const APPROVAL_STAGE = 'approval';

export interface TrackingEstimate {
  id: string;
  lines: { description: string; quantity: string; lineTotal: string }[];
  subtotal: string;
  tax: string | null;
  taxRatePercent: string | null;
  total: string;
  notes: string | null;
  /** What the customer (or staff) already decided about this estimate. */
  decision: 'approved' | 'rejected' | null;
  /** True only while the ticket waits at Approval and nothing is decided yet. */
  canDecide: boolean;
}

/** Everything a customer may see on the tracking page. One whitelisted shape (spec §3, D17). */
export interface TrackingView extends Omit<PublicTicketStatus, 'ticket'> {
  ticket:
    | (NonNullable<PublicTicketStatus['ticket']> & {
        timeline: { label: string; at: string }[];
        notes: { body: string; at: string }[];
        estimate: TrackingEstimate | null;
        /**
         * What staff recorded about the work (M37, Q151): inspection findings, the repair log, test results and
         * handover notes. Newest version of each row only, oldest first, long text cut. For the assistant.
         */
        workReports: WorkReport[];
        callbackRequested: boolean;
        /** What the customer wrote to the shop from this page or through the assistant (M38). */
        customerMessages: { body: string; at: string; answered: boolean }[];
        /** The voice agent is on: the page offers a call in the browser (Q116). */
        voiceCall: boolean;
      })
    | null;
}

export interface WorkReport {
  kind: 'inspection' | 'repair' | 'test' | 'handover';
  text: string;
  at: string;
  /** Only for a test. */
  outcome?: 'passed' | 'failed';
}

/** Enough for any real report; a pasted wall of text is cut so each assistant turn stays cheap. */
const REPORT_MAX = 1500;
const cut = (text: string) => (text.length > REPORT_MAX ? `${text.slice(0, REPORT_MAX)}…` : text);

/** Rows no other row supersedes: the latest version of each record (D12). */
const latest = <R extends { id: string; supersedesId: string | null }>(rows: R[]): R[] => {
  const replaced = new Set(rows.map((r) => r.supersedesId));
  return rows.filter((r) => !replaced.has(r.id));
};

const current = <R extends { id: string; supersedesId: string | null }>(rows: R[]): R | null => {
  const replaced = new Set(rows.map((r) => r.supersedesId));
  return rows.find((r) => !replaced.has(r.id)) ?? null;
};

/** Hundredths: "1.5" and "2" as the estimate stores them. */
const trimQuantity = (quantity: string) => quantity.replace(/\.?0+$/, '') || '0';

export async function getView(token: string): Promise<TrackingView | null> {
  const found = await resolveToken(token);
  const base = found && (await getPublicStatus(token));
  if (!found || !base) return null;
  if (!base.ticket) return { ...base, ticket: null };
  const { ticketId } = found;

  const data = await withSystem(async (tx) => {
    const [head] = await tx
      .select({
        stageKey: workflowStages.key,
        onHold: tickets.onHold,
        closedAt: tickets.closedAt,
        timezone: businesses.timezone,
      })
      .from(tickets)
      .innerJoin(workflowStages, eq(workflowStages.id, tickets.stageId))
      .innerJoin(businesses, eq(businesses.id, tickets.businessId))
      .where(eq(tickets.id, ticketId));
    const history = await tx
      .select({ label: workflowStages.publicLabel, at: ticketHistory.occurredAt })
      .from(ticketHistory)
      .innerJoin(workflowStages, eq(workflowStages.id, ticketHistory.toStageId))
      .where(
        and(eq(ticketHistory.ticketId, ticketId), inArray(ticketHistory.event, ['created', 'stage_changed'])),
      )
      .orderBy(asc(ticketHistory.occurredAt));
    const publicNotes = await tx
      .select({ id: notes.id, supersedesId: notes.supersedesId, body: notes.body, at: notes.createdAt })
      .from(notes)
      .where(and(eq(notes.ticketId, ticketId), eq(notes.isInternal, false)))
      .orderBy(desc(notes.createdAt));
    const estimateRows = await tx
      .select()
      .from(estimates)
      .where(eq(estimates.ticketId, ticketId))
      .orderBy(desc(estimates.createdAt));
    const estimate = current(estimateRows);
    const lines = estimate
      ? await tx
          .select()
          .from(estimateLines)
          .where(eq(estimateLines.estimateId, estimate.id))
          .orderBy(asc(estimateLines.position))
      : [];
    const decisions = estimate
      ? await tx
          .select()
          .from(approvals)
          .where(and(eq(approvals.ticketId, ticketId), eq(approvals.estimateId, estimate.id)))
          .orderBy(desc(approvals.createdAt))
      : [];
    const open = await tx
      .select({ id: callbackRequests.id })
      .from(callbackRequests)
      .where(
        and(
          eq(callbackRequests.ticketId, ticketId),
          eq(callbackRequests.kind, 'callback'),
          eq(callbackRequests.status, 'open'),
        ),
      )
      .limit(1);
    const messages = await tx
      .select({
        body: callbackRequests.note,
        status: callbackRequests.status,
        at: callbackRequests.createdAt,
      })
      .from(callbackRequests)
      .where(and(eq(callbackRequests.ticketId, ticketId), eq(callbackRequests.kind, 'message')))
      .orderBy(asc(callbackRequests.createdAt));
    const [inspectionRows, repairRows, testRows, handoverRows] = await Promise.all([
      tx
        .select({
          id: inspections.id,
          supersedesId: inspections.supersedesId,
          text: inspections.findings,
          at: inspections.createdAt,
        })
        .from(inspections)
        .where(eq(inspections.ticketId, ticketId)),
      tx
        .select({
          id: repairEntries.id,
          supersedesId: repairEntries.supersedesId,
          text: repairEntries.notes,
          at: repairEntries.createdAt,
        })
        .from(repairEntries)
        .where(eq(repairEntries.ticketId, ticketId)),
      tx
        .select({
          id: testResults.id,
          supersedesId: testResults.supersedesId,
          text: testResults.notes,
          outcome: testResults.outcome,
          at: testResults.createdAt,
        })
        .from(testResults)
        .where(eq(testResults.ticketId, ticketId)),
      tx
        .select({
          id: handovers.id,
          supersedesId: handovers.supersedesId,
          text: handovers.notes,
          at: handovers.collectedAt,
        })
        .from(handovers)
        .where(eq(handovers.ticketId, ticketId)),
    ]);
    const reports = [
      ...latest(inspectionRows).map((r) => ({ kind: 'inspection' as const, text: r.text, at: r.at })),
      ...latest(repairRows).map((r) => ({ kind: 'repair' as const, text: r.text, at: r.at })),
      ...latest(testRows).map((r) => ({
        kind: 'test' as const,
        text: r.text ?? '',
        at: r.at,
        outcome: r.outcome,
      })),
      ...latest(handoverRows)
        .filter((r) => r.text)
        .map((r) => ({ kind: 'handover' as const, text: r.text!, at: r.at })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
    return {
      head,
      history,
      publicNotes,
      estimate,
      lines,
      decision: current(decisions),
      open,
      reports,
      messages,
    };
  });
  if (!data.head) return null;
  const { head, estimate } = data;

  // The same step twice in a row (a hold, a correction) is one line for the customer.
  const timeline: { label: string; at: string }[] = [];
  for (const row of data.history) {
    if (timeline.at(-1)?.label === row.label) continue;
    timeline.push({ label: row.label, at: formatDateTime(row.at, head.timezone) });
  }

  const decision = data.decision?.decision ?? null;
  return {
    ...base,
    ticket: {
      ...base.ticket,
      timeline,
      notes: data.publicNotes
        .filter((n) => !data.publicNotes.some((other) => other.supersedesId === n.id))
        .reverse()
        .map((n) => ({ body: n.body, at: formatDateTime(n.at, head.timezone) })),
      estimate: estimate
        ? {
            id: estimate.id,
            lines: data.lines.map((l) => ({
              description: l.description,
              quantity: trimQuantity(l.quantity),
              lineTotal: formatMoney(Math.round(Number(l.quantity) * l.unitPriceMinor), estimate.currency),
            })),
            subtotal: formatMoney(estimate.subtotalMinor, estimate.currency),
            tax: estimate.taxMinor > 0 ? formatMoney(estimate.taxMinor, estimate.currency) : null,
            taxRatePercent: estimate.taxMinor > 0 ? String(estimate.taxRateBp / 100) : null,
            total: formatMoney(estimate.amountMinor, estimate.currency),
            notes: estimate.notes,
            decision,
            canDecide:
              head.stageKey === APPROVAL_STAGE && !head.onHold && head.closedAt === null && decision === null,
          }
        : null,
      workReports: data.reports.map((r) => ({
        kind: r.kind,
        text: cut(r.text.trim()),
        at: formatDateTime(r.at, head.timezone),
        ...('outcome' in r ? { outcome: r.outcome } : {}),
      })),
      callbackRequested: data.open.length > 0,
      customerMessages: data.messages.slice(-20).map((m) => ({
        body: m.body ?? '',
        at: formatDateTime(m.at, head.timezone),
        answered: m.status === 'done',
      })),
      voiceCall: await isWebCallOpen(found.businessId),
    },
  };
}

/**
 * The customer decides on the estimate shown to them (spec §9). The decision and the move to the next step
 * are saved together or not at all; a stale estimate or another step is refused by the records service.
 */
export async function decide(token: string, raw: unknown): Promise<{ decision: 'approved' | 'rejected' }> {
  const input = TrackingDecisionSchema.parse(raw);
  const found = await resolveToken(token);
  if (!found) throw new NotFoundError();
  await hit(`decide:${found.ticketId}`, { max: 10, windowSec: 300 });

  const actor = customerActor(found.businessId, randomUUID());
  await withCustomerScope(found.businessId, async () => {
    const { timezone } = await getBusiness(actor);
    // The step to move to is the one the business wired to this decision, not a fixed key.
    const moves = await getAvailableTransitions(actor, found.ticketId);
    const move = moves.find((m) => m.needs === input.decision);
    if (!move) throw new WorkflowError('QZ_WRONG_STEP', undefined, STRINGS.errors.QZ_WRONG_STEP);
    await recordApproval(actor, {
      ticketId: found.ticketId,
      estimateId: input.estimateId,
      decision: input.decision,
      decidedByName: input.name,
      decidedAt: toZonedInput(new Date(), timezone),
      channel: 'tracking_link',
      then: { toStageKey: move.toStageKey, expectedFromStageKey: APPROVAL_STAGE },
    });
  });
  // The scope above joined everything into one transaction, so events go out after it committed.
  await events.dispatchPending();
  return { decision: input.decision };
}

/** The customer asks to be called. One open request per ticket; asking again changes nothing. */
export async function requestCallback(token: string, raw: unknown): Promise<void> {
  const input = CallbackRequestSchema.parse(raw);
  const found = await resolveToken(token);
  if (!found) throw new NotFoundError();
  await hit(`callback:${found.ticketId}`, { max: 5, windowSec: 600 });

  const actor = customerActor(found.businessId, randomUUID());
  await withCustomerScope(found.businessId, async (tx) => {
    const [ticket] = await tx
      .select({ customerId: tickets.customerId })
      .from(tickets)
      .where(eq(tickets.id, found.ticketId));
    if (!ticket) throw new NotFoundError();
    const [open] = await tx
      .select({ id: callbackRequests.id })
      .from(callbackRequests)
      .where(
        and(
          eq(callbackRequests.ticketId, found.ticketId),
          eq(callbackRequests.kind, 'callback'),
          eq(callbackRequests.status, 'open'),
        ),
      );
    if (open) return;
    // No RETURNING: the id is not needed, and the actor has no read policy to satisfy.
    await tx.insert(callbackRequests).values({
      businessId: found.businessId,
      ticketId: found.ticketId,
      customerId: ticket.customerId,
      source: 'tracking',
      preferredTime: input.preferredTime,
      note: input.note,
    });
    await audit.record(tx, actor, 'callback.request', 'ticket', found.ticketId);
    await events.emit(tx, actor, 'callback.requested', 'ticket', found.ticketId, {
      ticketId: found.ticketId,
    });
  });
  // After commit, so the shop's alert email goes out now (M38).
  await events.dispatchPending();
}

/**
 * The customer writes to the shop (M38, Q155): from the tracking page, or passed on by the assistant. Staff see it
 * in Customer requests and on the ticket, and the company is emailed. 5 an hour per ticket.
 */
export async function sendMessage(token: string, raw: unknown): Promise<void> {
  const input = CustomerMessageSchema.parse(raw);
  const found = await resolveToken(token);
  if (!found) throw new NotFoundError();
  await hit(`message:${found.ticketId}`, { max: 5, windowSec: 3600 });

  const actor = customerActor(found.businessId, randomUUID());
  await withCustomerScope(found.businessId, async (tx) => {
    const [ticket] = await tx
      .select({ customerId: tickets.customerId })
      .from(tickets)
      .where(eq(tickets.id, found.ticketId));
    if (!ticket) throw new NotFoundError();
    await tx.insert(callbackRequests).values({
      businessId: found.businessId,
      ticketId: found.ticketId,
      customerId: ticket.customerId,
      source: 'tracking',
      kind: 'message',
      note: input.message,
    });
    await audit.record(tx, actor, 'customer.message', 'ticket', found.ticketId);
    await events.emit(tx, actor, 'customer.message', 'ticket', found.ticketId, { ticketId: found.ticketId });
  });
  await events.dispatchPending();
}

export interface CallbackRow {
  id: string;
  kind: 'callback' | 'message';
  source: string;
  preferredTime: string | null;
  note: string | null;
  status: 'open' | 'done';
  createdAt: Date;
}

/** Staff: the callback requests on a ticket, newest first. */
export async function listCallbacks(actor: ActorContext, ticketId: string): Promise<CallbackRow[]> {
  const rows = await withActor(actor, (tx) =>
    tx
      .select()
      .from(callbackRequests)
      .where(and(eq(callbackRequests.ticketId, ticketId), eq(callbackRequests.businessId, actor.businessId)))
      .orderBy(desc(callbackRequests.createdAt)),
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind as CallbackRow['kind'],
    source: r.source,
    preferredTime: r.preferredTime,
    note: r.note,
    status: r.status as 'open' | 'done',
    createdAt: r.createdAt,
  }));
}

/** Staff: the person has been called. */
export async function markCallbackDone(actor: ActorContext, callbackId: string): Promise<void> {
  assertCan(actor, 'ticket.update');
  await withActor(actor, async (tx) => {
    // The update policy needs the row to be visible, so a ticket the person cannot open is "not found".
    const rows = await tx
      .update(callbackRequests)
      .set({ status: 'done', doneBy: actor.userId, doneAt: new Date() })
      .where(
        and(
          eq(callbackRequests.id, callbackId),
          eq(callbackRequests.businessId, actor.businessId),
          eq(callbackRequests.status, 'open'),
        ),
      )
      .returning({ ticketId: callbackRequests.ticketId });
    const row = rows[0];
    if (!row) throw new NotFoundError();
    await audit.record(tx, actor, 'callback.done', 'ticket', row.ticketId, undefined, { callbackId });
  });
}

export interface OpenCallback {
  id: string;
  kind: string;
  ticketId: string;
  ticketNumber: string;
  customerName: string;
  source: string;
  preferredTime: string | null;
  note: string | null;
  createdAt: Date;
}

/** Staff: everyone waiting for a call, oldest first (spec §8 callback queue). */
export async function listOpenCallbacks(actor: ActorContext): Promise<OpenCallback[]> {
  assertCan(actor, 'callback.manage');
  return withActor(actor, (tx) =>
    tx
      .select({
        id: callbackRequests.id,
        kind: callbackRequests.kind,
        ticketId: callbackRequests.ticketId,
        ticketNumber: tickets.ticketNumber,
        customerName: customers.fullName,
        source: callbackRequests.source,
        preferredTime: callbackRequests.preferredTime,
        note: callbackRequests.note,
        createdAt: callbackRequests.createdAt,
      })
      .from(callbackRequests)
      .innerJoin(tickets, eq(tickets.id, callbackRequests.ticketId))
      .innerJoin(customers, eq(customers.id, callbackRequests.customerId))
      .where(and(eq(callbackRequests.businessId, actor.businessId), eq(callbackRequests.status, 'open')))
      .orderBy(asc(callbackRequests.createdAt))
      .limit(200),
  );
}
