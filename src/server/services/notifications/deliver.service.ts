import { and, desc, eq, ne, sql } from 'drizzle-orm';
import {
  businesses,
  callbackRequests,
  customers,
  estimates,
  notificationLog,
  tickets,
  workflowStages,
} from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { withActor } from '@/server/db/with-actor';
import { ConflictError, NotFoundError } from '@/server/lib/errors';
import { logger } from '@/server/lib/logger';
import * as audit from '@/server/services/audit';
import { assertCanOnTicket, type ActorContext } from '@/server/services/permissions';
import { trackingUrl } from '@/server/services/qr';
import { toBranding } from '@/server/services/tenancy';
import { isChatOpen } from '@/server/services/billing';
import { isWebCallOpen } from '@/server/services/voice';
import { formatMoney } from '@/shared/domain/money';
import { BusinessSettingsSchema } from '@/shared/schemas/tenancy';
import { STRINGS } from '@/shared/strings/en';
import type { NotificationChannel } from './channel';
import { EmailChannel } from './email-channel';
import { LogChannel } from './log-channel';
import { renderShopAlert, type ShopAlertKind } from './shop-alert';
import { renderEmail, type TemplateKey } from './templates';
import { getEnv } from '@/server/env';

/** The event shape this module reads. Matches `DomainEvent` without importing the events module. */
export interface EventLike {
  id: string;
  type: string;
  aggregateId: string;
  payload: unknown;
  /** Who caused the event: `customer` for a decision made on the status page. */
  actorType?: string | null;
}

const emailChannel = (): NotificationChannel => (getEnv().SMTP_HOST ? EmailChannel : LogChannel);

interface Context {
  businessId: string;
  ticketId: string;
  ticketNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string | null;
  trackingVersion: number;
  trackingRevoked: boolean;
  settings: ReturnType<typeof BusinessSettingsSchema.parse>;
  business: ReturnType<typeof toBranding>;
}

async function loadContext(ticketId: string): Promise<Context | null> {
  const [row] = await withSystem((tx) =>
    tx
      .select({
        businessId: tickets.businessId,
        ticketNumber: tickets.ticketNumber,
        customerId: tickets.customerId,
        trackingVersion: tickets.trackingVersion,
        trackingRevokedAt: tickets.trackingRevokedAt,
        customerName: customers.fullName,
        customerEmail: customers.email,
        businessName: businesses.name,
        branding: businesses.branding,
        settings: businesses.settings,
      })
      .from(tickets)
      .innerJoin(
        customers,
        and(eq(customers.id, tickets.customerId), eq(customers.businessId, tickets.businessId)),
      )
      .innerJoin(businesses, eq(businesses.id, tickets.businessId))
      .where(eq(tickets.id, ticketId)),
  );
  if (!row) return null;
  return {
    businessId: row.businessId,
    ticketId,
    ticketNumber: row.ticketNumber,
    customerId: row.customerId,
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    trackingVersion: row.trackingVersion,
    trackingRevoked: row.trackingRevokedAt !== null,
    settings: BusinessSettingsSchema.parse(row.settings),
    business: toBranding(row.businessName, row.branding),
  };
}

/** The call and chat links go in emails only when those pages would open: a Gemini key and the plan (M32, M34). */
async function assistantOffered(businessId: string): Promise<{ chat: boolean; call: boolean }> {
  if (!getEnv().GEMINI_API_KEY) return { chat: false, call: false };
  const [chat, call] = await Promise.all([
    isChatOpen(businessId).catch(() => false),
    isWebCallOpen(businessId).catch(() => false),
  ]);
  return { chat, call };
}

async function assistantLinks(businessId: string, link: string) {
  const offered = await assistantOffered(businessId);
  if (!offered.chat && !offered.call) return null;
  return { callUrl: offered.call ? `${link}/call` : null, chatUrl: offered.chat ? `${link}/chat` : null };
}

const SWITCH: Partial<Record<TemplateKey, keyof Context['settings']['notifications']>> = {
  ticket_created: 'ticketCreated',
  stage_changed: 'stageChanged',
  estimate_ready: 'estimateReady',
  ready_for_pickup: 'readyForPickup',
};

export type DeliveryOutcome = 'sent' | 'logged' | 'failed' | 'skipped';

/** Renders one email and sends it, then writes the log row. Never throws for a delivery problem. */
async function deliver(
  ctx: Context,
  key: TemplateKey,
  options: {
    eventId?: string;
    stageLabel?: string;
    /** The step key, kept in the log so the customer hears about each step once. */
    stageKey?: string;
    estimateTotal?: string;
    ignoreSwitch?: boolean;
  },
): Promise<DeliveryOutcome> {
  const switchName = SWITCH[key];
  if (!options.ignoreSwitch && switchName && !ctx.settings.notifications[switchName]) return 'skipped';
  if (!ctx.customerEmail) return 'skipped';

  if (options.eventId) {
    // The same event delivered twice sends one email.
    const [seen] = await withSystem((tx) =>
      tx
        .select({ id: notificationLog.id })
        .from(notificationLog)
        .where(and(eq(notificationLog.eventId, options.eventId!), eq(notificationLog.templateKey, key))),
    );
    if (seen) return 'skipped';
  }

  if (options.stageKey) {
    // A ticket sent back (a failed test returns it to Repair) does not tell the customer the same step again.
    const [told] = await withSystem((tx) =>
      tx
        .select({ id: notificationLog.id })
        .from(notificationLog)
        .where(
          and(
            eq(notificationLog.ticketId, ctx.ticketId),
            eq(notificationLog.templateKey, key),
            ne(notificationLog.status, 'failed'),
            sql`${notificationLog.payloadRedacted}->>'stage' = ${options.stageKey}`,
          ),
        )
        .limit(1),
    );
    if (told) return 'skipped';
  }

  const link = ctx.trackingRevoked ? null : trackingUrl(ctx.ticketId, ctx.trackingVersion);
  const email = renderEmail({
    key,
    vocabulary: ctx.settings.vocabulary,
    business: ctx.business,
    customerName: ctx.customerName,
    ticketNumber: ctx.ticketNumber,
    stageLabel: options.stageLabel,
    estimateTotal: options.estimateTotal,
    trackingUrl: link,
    assistant: link ? await assistantLinks(ctx.businessId, link) : null,
  });
  const channel = emailChannel();
  const result = await channel.send({
    to: ctx.customerEmail,
    subject: email.subject,
    text: email.text,
    html: email.html,
    fromName: ctx.business.name,
    replyTo: ctx.business.email ?? undefined,
  });

  // The address is never stored: the customer row holds it, the log only says that a message went out.
  await withSystem((tx) =>
    tx.insert(notificationLog).values({
      businessId: ctx.businessId,
      channel: channel.key,
      templateKey: key,
      recipientCustomerId: ctx.customerId,
      ticketId: ctx.ticketId,
      eventId: options.eventId,
      status: result.status,
      provider: result.provider,
      payloadRedacted: {
        ticketNumber: ctx.ticketNumber,
        ...(options.stageKey ? { stage: options.stageKey } : {}),
      },
    }),
  );
  if (result.status === 'failed') logger.warn('customer email failed', { ticketId: ctx.ticketId, key });
  return result.status;
}

/** The newest estimate's total (a correction is the newer row), formatted; undefined when there is none. */
async function estimateTotal(ctx: Context): Promise<string | undefined> {
  const [row] = await withSystem((tx) =>
    tx
      .select({ amountMinor: estimates.amountMinor, currency: estimates.currency })
      .from(estimates)
      .where(and(eq(estimates.ticketId, ctx.ticketId), eq(estimates.businessId, ctx.businessId)))
      .orderBy(desc(estimates.createdAt))
      .limit(1),
  );
  return row ? formatMoney(row.amountMinor, row.currency) : undefined;
}

/**
 * Emails the company's contact address (branding) about a new call-back request or customer message (M38,
 * Q154), or the customer's decision on an estimate (Q159). Nothing when the company has no contact email. Staff also see it in Customer requests.
 */
async function alertShop(ctx: Context, kind: ShopAlertKind): Promise<void> {
  const to = ctx.business.email;
  if (!to) return;
  if (kind === 'approved' || kind === 'rejected') {
    await sendShopAlert(ctx, to, kind, {
      text: null,
      preferredTime: null,
      estimateTotal: await estimateTotal(ctx),
    });
    return;
  }
  const [request] = await withSystem((tx) =>
    tx
      .select({ note: callbackRequests.note, preferredTime: callbackRequests.preferredTime })
      .from(callbackRequests)
      .where(
        and(
          eq(callbackRequests.ticketId, ctx.ticketId),
          eq(callbackRequests.businessId, ctx.businessId),
          eq(callbackRequests.kind, kind),
        ),
      )
      .orderBy(desc(callbackRequests.createdAt))
      .limit(1),
  );
  if (!request) return;
  await sendShopAlert(ctx, to, kind, { text: request.note, preferredTime: request.preferredTime });
}

async function sendShopAlert(
  ctx: Context,
  to: string,
  kind: ShopAlertKind,
  extra: { text: string | null; preferredTime: string | null; estimateTotal?: string },
): Promise<void> {
  const email = renderShopAlert({
    kind,
    vocabulary: ctx.settings.vocabulary,
    businessName: ctx.business.name,
    ticketNumber: ctx.ticketNumber,
    customerName: ctx.customerName,
    ...extra,
    ticketUrl: `${getEnv().APP_BASE_URL}/tickets/${ctx.ticketId}`,
  });
  const result = await emailChannel().send({ to, fromName: STRINGS.app.name, ...email });
  if (result.status === 'failed') logger.warn('shop alert failed', { ticketId: ctx.ticketId, kind });
}

/**
 * Turns one domain event into at most one customer email. Called by the event dispatcher. A problem with
 * one customer's email must not hold up the others, so errors are logged and swallowed (Q90).
 */
export async function handleEvent(event: EventLike): Promise<void> {
  try {
    const ctx = await loadContext(event.aggregateId);
    if (!ctx) return;

    if (event.type === 'callback.requested' || event.type === 'customer.message') {
      await alertShop(ctx, event.type === 'callback.requested' ? 'callback' : 'message');
      return;
    }
    // The customer decided on the status page: the shop hears at once. A decision staff record is not sent.
    if (event.type === 'estimate.approved' || event.type === 'estimate.rejected') {
      if (event.actorType === 'customer') {
        await alertShop(ctx, event.type === 'estimate.approved' ? 'approved' : 'rejected');
      }
      return;
    }
    if (event.type === 'ticket.created') {
      await deliver(ctx, 'ticket_created', { eventId: event.id });
      return;
    }
    if (event.type !== 'ticket.stage_changed') return;

    const to = (event.payload as { to?: string } | null)?.to;
    if (!to) return;
    // The step the ticket moved to, by key, in this ticket's own workflow.
    const [stage] = await withSystem((tx) =>
      tx
        .select({ publicLabel: workflowStages.publicLabel, closesOnEnter: workflowStages.closesOnEnter })
        .from(tickets)
        .innerJoin(
          workflowStages,
          and(eq(workflowStages.serviceTypeId, tickets.serviceTypeId), eq(workflowStages.key, to)),
        )
        .where(eq(tickets.id, event.aggregateId)),
    );
    if (!stage) return;
    if (to === 'approval') {
      await deliver(ctx, 'estimate_ready', {
        eventId: event.id,
        estimateTotal: await estimateTotal(ctx),
      });
    } else if (to === 'handover') await deliver(ctx, 'ready_for_pickup', { eventId: event.id });
    else if (!stage.closesOnEnter) {
      await deliver(ctx, 'stage_changed', {
        eventId: event.id,
        stageLabel: stage.publicLabel,
        stageKey: to,
      });
    }
  } catch (error) {
    logger.error('notification failed', { eventId: event.id, error });
  }
}

/** Staff: email the customer their tracking link now. Needs `ticket.update` and an email on the customer. */
export async function sendTrackingLink(actor: ActorContext, ticketId: string): Promise<DeliveryOutcome> {
  await assertCanOnTicket(actor, 'ticket.update', ticketId);
  const ctx = await loadContext(ticketId);
  if (!ctx || ctx.businessId !== actor.businessId) throw new NotFoundError();
  if (!ctx.customerEmail) throw new ConflictError('QZ_NO_EMAIL', STRINGS.errors.QZ_NO_EMAIL);
  if (ctx.trackingRevoked) throw new ConflictError('QZ_LINK_OFF', STRINGS.errors.QZ_LINK_OFF);
  const outcome = await deliver(ctx, 'tracking_link', { ignoreSwitch: true });
  await withActor(actor, (tx) => audit.record(tx, actor, 'notification.tracking_link', 'ticket', ticketId));
  return outcome;
}
