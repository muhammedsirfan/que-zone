import { and, eq, isNull, sql } from 'drizzle-orm';
import { businesses, tickets, workflowStages } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { withActor } from '@/server/db/with-actor';
import { getEnv } from '@/server/env';
import { ForbiddenError, NotFoundError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import { assertCanOnTicket, can, type ActorContext, type Resource } from '@/server/services/permissions';
import { getBranding, type Branding } from '@/server/services/tenancy';
import { BusinessSettingsSchema, FeatureFlagsSchema } from '@/shared/schemas/tenancy';
import { fill, type Vocabulary } from '@/shared/domain/vocabulary';
import { STRINGS } from '@/shared/strings/en';
import { decodeToken, encodeToken } from './token';

const ticketIs = (actor: ActorContext, ticketId: string) =>
  and(eq(tickets.id, ticketId), eq(tickets.businessId, actor.businessId), isNull(tickets.deletedAt));

/** The address to put in the ticket's QR code, or null if the tag is switched off. */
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
  return `${env.APP_BASE_URL}/t/${token}`;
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
 * Public: whoever holds a valid token may learn which ticket it is. Privileged, because the visitor has
 * no account. Unknown, switched-off and tampered tokens all answer null.
 */
export async function resolveToken(token: string): Promise<{ ticketId: string; businessId: string } | null> {
  const decoded = decodeToken(token, getEnv().QR_SECRETS);
  if (!decoded) return null;
  const [row] = await withSystem((tx) =>
    tx
      .select({
        businessId: tickets.businessId,
        version: tickets.qrTokenVersion,
        revokedAt: tickets.qrRevokedAt,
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
  } | null;
}

export async function getPublicStatus(token: string): Promise<PublicTicketStatus | null> {
  const found = await resolveToken(token);
  if (!found) return null;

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
  const closed = row.closedAt !== null;
  return {
    business,
    vocabulary,
    ticket: {
      ticketNumber: row.ticketNumber,
      itemSummary: statusPage.showItemSummary
        ? [row.itemType, row.itemBrand, row.itemModel].filter(Boolean).join(' ')
        : null,
      stagePublicLabel: row.stagePublicLabel,
      onHold: row.onHold,
      holdReasonPublic:
        row.onHold && row.holdReason ? STRINGS.publicStatus.holdReasons[row.holdReason] : null,
      expectedDate: statusPage.showExpectedDate && !closed ? row.expectedDate : null,
      closed,
      resolutionPublic:
        closed && row.resolution ? fill(STRINGS.publicStatus.resolutions[row.resolution], vocabulary) : null,
    },
  };
}
