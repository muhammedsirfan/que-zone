import { and, eq, isNull, sql } from 'drizzle-orm';
import { businesses, customFieldDefinitions, tickets, workflowStages } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { withActor } from '@/server/db/with-actor';
import { getEnv } from '@/server/env';
import { ForbiddenError, NotFoundError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import {
  assertCan,
  assertCanOnTicket,
  can,
  type ActorContext,
  type Resource,
} from '@/server/services/permissions';
import { getBranding, type Branding } from '@/server/services/tenancy';
import { BusinessSettingsSchema, FeatureFlagsSchema } from '@/shared/schemas/tenancy';
import { fill, type Vocabulary } from '@/shared/domain/vocabulary';
import { formatFieldValue } from '@/shared/schemas/fields';
import { STRINGS } from '@/shared/strings/en';
import { decodeToken, encodeToken } from './token';

const ticketIs = (actor: ActorContext, ticketId: string) =>
  and(eq(tickets.id, ticketId), eq(tickets.businessId, actor.businessId), isNull(tickets.deletedAt));

/**
 * The address to put in the ticket's QR code, or null if the tag is switched off. It is the staff scan
 * address (spec §3): opening it needs a staff sign-in.
 */
export async function getTagUrl(actor: ActorContext, ticketId: string): Promise<string | null> {
  const [ticket] = await withActor(actor, (tx) =>
    tx
      .select({
        technicianId: tickets.assignedTechnicianId,
        version: tickets.qrTokenVersion,
        revokedAt: tickets.qrRevokedAt,
      })
      .from(tickets)
      .where(ticketIs(actor, ticketId)),
  );
  if (!ticket) throw new NotFoundError();
  const resource: Resource = { type: 'ticket', assignedTechnicianId: ticket.technicianId };
  if (!can(actor, 'label.print', resource) && !can(actor, 'qr.manage', resource)) throw new ForbiddenError();
  if (ticket.revokedAt) return null;

  const env = getEnv();
  const token = encodeToken(ticketId, ticket.version, env.QR_SECRETS, env.QR_ACTIVE_KID);
  return `${env.APP_BASE_URL}/s/${token}`;
}

/** Raising the version is what makes printed codes stop working. */
async function changeTag(actor: ActorContext, ticketId: string, action: 'regenerate' | 'revoke') {
  await assertCanOnTicket(actor, 'qr.manage', ticketId);
  await withActor(actor, async (tx) => {
    const [row] = await tx
      .update(tickets)
      .set({
        qrTokenVersion: sql`${tickets.qrTokenVersion} + 1`,
        qrRevokedAt: action === 'revoke' ? new Date() : null,
        version: sql`${tickets.version} + 1`,
      })
      .where(ticketIs(actor, ticketId))
      .returning({ tagVersion: tickets.qrTokenVersion });
    if (!row) throw new NotFoundError();
    await audit.record(tx, actor, `qr.${action}`, 'ticket', ticketId, undefined, {
      tagVersion: row.tagVersion,
    });
    await events.emit(
      tx,
      actor,
      action === 'revoke' ? 'qr.revoked' : 'qr.regenerated',
      'ticket',
      ticketId,
      {},
    );
  });
}

/** Switches the old code off and gives the ticket a new one. */
export const regenerateTag = (actor: ActorContext, ticketId: string) =>
  changeTag(actor, ticketId, 'regenerate');

export const revokeTag = (actor: ActorContext, ticketId: string) => changeTag(actor, ticketId, 'revoke');

/**
 * Staff scan (spec §5.2): the ticket a sticker belongs to, read **through RLS**, so a sticker of another
 * business, or a ticket the person may not open, answers null like a switched-off or made-up one.
 */
export async function resolveScan(actor: ActorContext, token: string): Promise<{ ticketId: string } | null> {
  const decoded = decodeToken(token, getEnv().QR_SECRETS);
  if (!decoded) return null;
  const [row] = await withActor(actor, (tx) =>
    tx
      .select({ version: tickets.qrTokenVersion, revokedAt: tickets.qrRevokedAt })
      .from(tickets)
      .where(ticketIs(actor, decoded.ticketId)),
  );
  if (!row || row.revokedAt || !decoded.verify(row.version)) return null;
  return { ticketId: decoded.ticketId };
}

/**
 * The address to send to the customer, or null if the link is switched off. Staff who may open the ticket
 * can read it (Q88: it is a different token from the sticker's).
 */
export async function getTrackingUrl(actor: ActorContext, ticketId: string): Promise<string | null> {
  const [ticket] = await withActor(actor, (tx) =>
    tx
      .select({
        technicianId: tickets.assignedTechnicianId,
        version: tickets.trackingVersion,
        revokedAt: tickets.trackingRevokedAt,
      })
      .from(tickets)
      .where(ticketIs(actor, ticketId)),
  );
  if (!ticket) throw new NotFoundError();
  assertCan(actor, 'ticket.read', { type: 'ticket', assignedTechnicianId: ticket.technicianId });
  if (ticket.revokedAt) return null;
  return trackingUrl(ticketId, ticket.version);
}

/** The same address from a ticket id and version, for the emails that run without a signed-in user. */
export function trackingUrl(ticketId: string, version: number): string {
  const env = getEnv();
  return `${env.APP_BASE_URL}/t/${encodeToken(ticketId, version, env.QR_SECRETS, env.QR_ACTIVE_KID, 'track')}`;
}

/** Raising the version switches the customer's old link off. */
async function changeTracking(actor: ActorContext, ticketId: string, action: 'regenerate' | 'revoke') {
  await assertCanOnTicket(actor, 'qr.manage', ticketId);
  await withActor(actor, async (tx) => {
    const [row] = await tx
      .update(tickets)
      .set({
        trackingVersion: sql`${tickets.trackingVersion} + 1`,
        trackingRevokedAt: action === 'revoke' ? new Date() : null,
        version: sql`${tickets.version} + 1`,
      })
      .where(ticketIs(actor, ticketId))
      .returning({ trackingVersion: tickets.trackingVersion });
    if (!row) throw new NotFoundError();
    await audit.record(tx, actor, `tracking.${action}`, 'ticket', ticketId, undefined, {
      trackingVersion: row.trackingVersion,
    });
    await events.emit(
      tx,
      actor,
      `tracking.${action === 'revoke' ? 'revoked' : 'regenerated'}`,
      'ticket',
      ticketId,
      {},
    );
  });
}

export const regenerateTracking = (actor: ActorContext, ticketId: string) =>
  changeTracking(actor, ticketId, 'regenerate');
export const revokeTracking = (actor: ActorContext, ticketId: string) =>
  changeTracking(actor, ticketId, 'revoke');

/**
 * Public: whoever holds a valid tracking link may learn which ticket it is. Privileged, because the visitor
 * has no account. Unknown, switched-off, tampered and sticker tokens all answer null.
 */
export async function resolveToken(token: string): Promise<{ ticketId: string; businessId: string } | null> {
  const decoded = decodeToken(token, getEnv().QR_SECRETS, 'track');
  if (!decoded) return null;
  const [row] = await withSystem((tx) =>
    tx
      .select({
        businessId: tickets.businessId,
        version: tickets.trackingVersion,
        revokedAt: tickets.trackingRevokedAt,
      })
      .from(tickets)
      .where(and(eq(tickets.id, decoded.ticketId), isNull(tickets.deletedAt))),
  );
  if (!row || row.revokedAt || !decoded.verify(row.version)) return null;
  return { ticketId: decoded.ticketId, businessId: row.businessId };
}

/** Everything a customer may see (PLAN D17). Add nothing here without a decision. */
export interface PublicTicketStatus {
  business: Branding;
  /** The business's own words, so the page speaks them. */
  vocabulary: Vocabulary;
  /** Null when the business has switched the status page off. */
  ticket: {
    ticketNumber: string;
    itemSummary: string | null;
    stagePublicLabel: string;
    onHold: boolean;
    holdReasonPublic: string | null;
    expectedDate: string | null;
    closed: boolean;
    resolutionPublic: string | null;
    /** Custom fields the business marked public: label and text only. */
    fields: { label: string; value: string }[];
  } | null;
}

/** Public fields only (PLAN D17): a private field's label and value never leave this function. */
async function publicFields(
  businessId: string,
  serviceTypeId: string,
  stored: unknown,
): Promise<{ label: string; value: string }[]> {
  const values = (stored ?? {}) as Record<string, string | number | boolean>;
  const definitions = await withSystem((tx) =>
    tx
      .select({
        key: customFieldDefinitions.key,
        label: customFieldDefinitions.label,
        serviceTypeId: customFieldDefinitions.serviceTypeId,
      })
      .from(customFieldDefinitions)
      .where(
        and(
          eq(customFieldDefinitions.businessId, businessId),
          eq(customFieldDefinitions.entity, 'ticket'),
          eq(customFieldDefinitions.isPublic, true),
          eq(customFieldDefinitions.isActive, true),
        ),
      )
      .orderBy(customFieldDefinitions.position),
  );
  return definitions
    .filter((d) => d.serviceTypeId === null || d.serviceTypeId === serviceTypeId)
    .filter((d) => Object.hasOwn(values, d.key) && values[d.key] !== undefined)
    .map((d) => {
      const value = values[d.key]!;
      return {
        label: d.label,
        value: formatFieldValue(value),
      };
    });
}

export async function getPublicStatus(token: string): Promise<PublicTicketStatus | null> {
  const found = await resolveToken(token);
  if (!found) return null;
  return getPublicStatusForTicket(found.businessId, found.ticketId);
}

/**
 * The same whitelisted view for a ticket found another way: the voice agent after it verified the caller
 * (spec §9 Agent API). Callers must have done that check.
 */
export async function getPublicStatusForTicket(
  businessId: string,
  ticketId: string,
): Promise<PublicTicketStatus | null> {
  const found = { businessId, ticketId };

  const [row] = await withSystem((tx) =>
    tx
      .select({
        ticketNumber: tickets.ticketNumber,
        itemType: tickets.itemType,
        itemBrand: tickets.itemBrand,
        itemModel: tickets.itemModel,
        stagePublicLabel: workflowStages.publicLabel,
        onHold: tickets.onHold,
        holdReason: tickets.holdReason,
        expectedDate: tickets.expectedDate,
        closedAt: tickets.closedAt,
        resolution: tickets.resolution,
        serviceTypeId: tickets.serviceTypeId,
        customFields: tickets.customFields,
        settings: businesses.settings,
        featureFlags: businesses.featureFlags,
      })
      .from(tickets)
      .innerJoin(workflowStages, eq(workflowStages.id, tickets.stageId))
      .innerJoin(businesses, eq(businesses.id, tickets.businessId))
      .where(and(eq(tickets.id, found.ticketId), eq(tickets.businessId, found.businessId))),
  );
  if (!row) return null;

  const business = await getBranding(found.businessId);
  const { vocabulary } = BusinessSettingsSchema.parse(row.settings);
  if (!FeatureFlagsSchema.parse(row.featureFlags).customerStatusPage) {
    return { business, vocabulary, ticket: null };
  }

  const { statusPage } = BusinessSettingsSchema.parse(row.settings);
  const fields = await publicFields(found.businessId, row.serviceTypeId, row.customFields);
  const closed = row.closedAt !== null;
  return {
    business,
    vocabulary,
    ticket: {
      ticketNumber: row.ticketNumber,
      itemSummary: statusPage.showItemSummary
        ? // Same order as the staff screens: brand, model, then what it is.
          [row.itemBrand, row.itemModel, row.itemType].filter(Boolean).join(' ')
        : null,
      // A finished job stays on its last step (Handover says "Ready for collection"), so say it is done.
      stagePublicLabel:
        closed && row.resolution && row.resolution !== 'cancelled'
          ? fill(STRINGS.publicStatus.collected, vocabulary)
          : row.stagePublicLabel,
      onHold: row.onHold,
      holdReasonPublic:
        row.onHold && row.holdReason ? STRINGS.publicStatus.holdReasons[row.holdReason] : null,
      expectedDate: statusPage.showExpectedDate && !closed ? row.expectedDate : null,
      closed,
      fields,
      resolutionPublic:
        closed && row.resolution ? fill(STRINGS.publicStatus.resolutions[row.resolution], vocabulary) : null,
    },
  };
}
