import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { and, eq, sql } from 'drizzle-orm';
import * as s from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { getEnv } from '@/server/env';
import { accessToken, type TestUser } from './index';

/** Privileged inserts for arranging data. Services replace these as later milestones add them. */
export async function makeCustomer(businessId: string): Promise<string> {
  const digits = String(Math.floor(Math.random() * 1e9)).padStart(9, '0');
  const [row] = await withSystem((tx) =>
    tx
      .insert(s.customers)
      .values({ businessId, fullName: 'Test Customer', phoneE164: `+9715${digits}` })
      .returning({ id: s.customers.id }),
  );
  return row!.id;
}

export async function initialStage(businessId: string, typeKey = 'electronics') {
  const [row] = await withSystem((tx) =>
    tx
      .select({ serviceTypeId: s.serviceTypes.id, stageId: s.workflowStages.id })
      .from(s.serviceTypes)
      .innerJoin(s.workflowStages, eq(s.workflowStages.serviceTypeId, s.serviceTypes.id))
      .where(
        and(
          eq(s.serviceTypes.businessId, businessId),
          eq(s.serviceTypes.key, typeKey),
          eq(s.workflowStages.isInitial, true),
        ),
      ),
  );
  return row!;
}

export async function makeTicket(
  businessId: string,
  options: { technicianId?: string; customerId?: string } = {},
): Promise<{ id: string; customerId: string; serviceTypeId: string; stageId: string }> {
  const customerId = options.customerId ?? (await makeCustomer(businessId));
  const { serviceTypeId, stageId } = await initialStage(businessId);
  const id = await withSystem(async (tx) => {
    // Same counter as app.next_ticket_seq(), so fixture tickets and service tickets never collide.
    const [counter] = await tx
      .insert(s.businessCounters)
      .values({ businessId, key: 'ticket', value: 1 })
      .onConflictDoUpdate({
        target: [s.businessCounters.businessId, s.businessCounters.key],
        set: { value: sql`${s.businessCounters.value} + 1` },
      })
      .returning({ value: s.businessCounters.value });
    const seq = counter!.value;
    const [row] = await tx
      .insert(s.tickets)
      .values({
        businessId,
        seq,
        ticketNumber: `T-${seq}`,
        customerId,
        serviceTypeId,
        stageId,
        itemType: 'Laptop',
        problemDescription: 'Does not start',
        assignedTechnicianId: options.technicianId,
      })
      .returning({ id: s.tickets.id });
    // Real tickets always have their first item and start with this history row.
    await tx.insert(s.ticketItems).values({
      businessId,
      ticketId: row!.id,
      position: 1,
      itemType: 'Laptop',
      problem: 'Does not start',
    });
    await tx
      .insert(s.ticketHistory)
      .values({ businessId, ticketId: row!.id, event: 'created', toStageId: stageId, actorType: 'system' });
    return row!.id;
  });
  return { id, customerId, serviceTypeId, stageId };
}

/**
 * One row in every tenant table that provisioning and user creation do not already fill.
 * AT4 fails when a tenant table has no row, so a new table must be added here.
 */
export async function fillTables(businessId: string, user: TestUser) {
  const ticket = await makeTicket(businessId);
  const base = { businessId, ticketId: ticket.id };
  const actor = { actorType: 'staff' as const, actorUserId: user.userId };
  await withSystem(async (tx) => {
    await tx
      .insert(s.customFieldDefinitions)
      .values({ businessId, key: 'color', label: 'Colour', type: 'text' });
    await tx.insert(s.ticketPhotos).values({
      ...base,
      kind: 'intake',
      storagePath: `${businessId}/${ticket.id}/${randomUUID()}.jpg`,
      contentType: 'image/jpeg',
      sizeBytes: 10,
    });
    await tx.insert(s.inspections).values({ ...base, findings: 'ok' });
    const [estimate] = await tx
      .insert(s.estimates)
      .values({ ...base, amountMinor: 100, subtotalMinor: 100, currency: 'AED' })
      .returning({ id: s.estimates.id });
    await tx.insert(s.estimateLines).values({
      ...base,
      estimateId: estimate!.id,
      position: 0,
      kind: 'other',
      description: 'Work',
      quantity: '1',
      unitPriceMinor: 100,
    });
    await tx.insert(s.approvals).values({
      ...base,
      estimateId: estimate!.id,
      decision: 'approved',
      decidedByName: 'C',
      decidedAt: new Date(),
    });
    await tx.insert(s.repairEntries).values({ ...base, notes: 'fixed' });
    await tx.insert(s.testResults).values({ ...base, outcome: 'passed' });
    const [item] = await tx
      .select({ id: s.ticketItems.id })
      .from(s.ticketItems)
      .where(eq(s.ticketItems.ticketId, ticket.id));
    await tx.insert(s.handoverItemChecks).values({ ...base, itemId: item!.id, method: 'manual' });
    await tx.insert(s.handovers).values({ ...base, collectedByName: 'C', collectedAt: new Date() });
    await tx.insert(s.notes).values({ ...base, body: 'note', authorType: 'staff' });
    await tx
      .insert(s.callbackRequests)
      .values({ ...base, customerId: ticket.customerId, source: 'tracking' });
    await tx.insert(s.staffAlerts).values({ ...base, kind: 'callback', eventId: randomUUID() });
    await tx.insert(s.staffAlertSeen).values({ businessId, userId: user.userId });
    await tx.insert(s.ticketHistory).values({ ...base, ...actor, event: 'created' });
    await tx
      .insert(s.auditLog)
      .values({ businessId, ...actor, action: 'ticket.create', entityType: 'ticket', entityId: ticket.id });
    await tx.insert(s.events).values({
      businessId,
      ...actor,
      type: 'ticket.created',
      aggregateType: 'ticket',
      aggregateId: ticket.id,
      payload: {},
    });
    await tx
      .insert(s.notificationLog)
      .values({ businessId, channel: 'sms', templateKey: 't', status: 'logged', provider: 'stub' });
    // M20 billing tables.
    const [band] = await tx
      .select({ planId: s.planBands.planId, id: s.planBands.id })
      .from(s.planBands)
      .limit(1);
    await tx.insert(s.subscriptions).values({
      businessId,
      planId: band!.planId,
      bandId: band!.id,
      status: 'active',
      currentPeriodStart: '2026-12-01',
      currentPeriodEnd: '2026-12-31',
    });
    await tx.insert(s.subscriptionEvents).values({ businessId, type: 'created', actorType: 'system' });
    await tx.insert(s.voiceWallets).values({ businessId, balanceMinor: 100 });
    // M21 voice tables.
    const [key] = await tx
      .insert(s.agentApiKeys)
      .values({ businessId, name: 'k', keyPrefix: 'qz_x', keyHash: randomUUID() })
      .returning({ id: s.agentApiKeys.id });
    const [call] = await tx
      .insert(s.callSessions)
      .values({
        businessId,
        provider: 'simulator',
        channel: 'phone',
        language: 'en',
        ticketId: ticket.id,
        customerId: ticket.customerId,
        apiKeyId: key!.id,
      })
      .returning({ id: s.callSessions.id });
    await tx.insert(s.walletLedger).values({
      businessId,
      kind: 'topup',
      amountMinor: 100,
      balanceAfterMinor: 100,
      actorType: 'system',
      callSessionId: call!.id,
    });
    // M34 chat metering.
    await tx
      .insert(s.chatSessions)
      .values({ businessId, ticketId: ticket.id, language: 'en', included: true });
    await tx.insert(s.invoices).values({
      businessId,
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      subscriptionMinor: 100,
      totalMinor: 100,
      dueAt: new Date(),
    });
  });
  return ticket;
}

/** A Supabase client acting with the user's own token, as someone with devtools could. */
export async function userClient(user: TestUser) {
  const env = getEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${await accessToken(user)}` } },
  });
}

export async function uploadPhoto(path: string): Promise<void> {
  const env = getEnv();
  const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false },
  });
  const { error } = await admin.storage
    .from('ticket-photos')
    .upload(path, new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' }), {
      contentType: 'image/jpeg',
    });
  if (error) throw new Error(`upload failed: ${error.message}`);
}
