import { and, asc, eq, isNull } from 'drizzle-orm';
import QRCode from 'qrcode';
import { customers, labelPresets, serviceTypes, tickets } from '@/server/db/schema';
import { withActor, type Tx } from '@/server/db/with-actor';
import { ConflictError, NotFoundError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import { assertCan, assertCanOnTicket, type ActorContext } from '@/server/services/permissions';
import { getTagUrl } from '@/server/services/qr';
import { getBranding, getBusiness } from '@/server/services/tenancy';
import { formatDate, toZonedInput } from '@/shared/domain/dates';
import type { LabelField } from '@/shared/domain/enums';
import { LabelPresetSchema, ServiceTypePresetSchema } from '@/shared/schemas/labels';
import { STRINGS } from '@/shared/strings/en';
import type { LabelData, LabelPreset } from './renderer';

const presetColumns = {
  id: labelPresets.id,
  name: labelPresets.name,
  widthMm: labelPresets.widthMm,
  heightMm: labelPresets.heightMm,
  qrSizeMm: labelPresets.qrSizeMm,
  fields: labelPresets.fields,
};

const presetIs = (actor: ActorContext, id: string) =>
  and(eq(labelPresets.id, id), eq(labelPresets.businessId, actor.businessId), isNull(labelPresets.deletedAt));

async function findPreset(tx: Tx, actor: ActorContext, id: string): Promise<LabelPreset> {
  const [row] = await tx.select(presetColumns).from(labelPresets).where(presetIs(actor, id));
  if (!row) throw new NotFoundError();
  return { ...row, fields: row.fields as LabelField[] };
}

export async function listPresets(actor: ActorContext): Promise<LabelPreset[]> {
  const rows = await withActor(actor, (tx) =>
    tx
      .select(presetColumns)
      .from(labelPresets)
      .where(and(eq(labelPresets.businessId, actor.businessId), isNull(labelPresets.deletedAt)))
      .orderBy(asc(labelPresets.widthMm), asc(labelPresets.name)),
  );
  return rows.map((row) => ({ ...row, fields: row.fields as LabelField[] }));
}

/** Creates a label size, or changes it when `id` is given. */
export async function upsertPreset(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const { id, ...values } = LabelPresetSchema.parse(raw);
  assertCan(actor, 'label_preset.manage');
  return withActor(actor, async (tx) => {
    const before = id ? await findPreset(tx, actor, id) : undefined;
    const [row] = id
      ? await tx
          .update(labelPresets)
          .set(values)
          .where(presetIs(actor, id))
          .returning({ id: labelPresets.id })
      : await tx
          .insert(labelPresets)
          .values({ ...values, businessId: actor.businessId, createdBy: actor.userId })
          .returning({ id: labelPresets.id });
    if (!row) throw new NotFoundError();
    await audit.record(
      tx,
      actor,
      'label_preset.save',
      'label_preset',
      row.id,
      before && { ...before },
      values,
    );
    await events.emit(tx, actor, 'label_preset.updated', 'label_preset', row.id, {});
    return row;
  });
}

export async function setServiceTypePreset(actor: ActorContext, raw: unknown): Promise<void> {
  const { serviceTypeId, labelPresetId } = ServiceTypePresetSchema.parse(raw);
  assertCan(actor, 'service_type.manage');
  await withActor(actor, async (tx) => {
    await findPreset(tx, actor, labelPresetId);
    const [row] = await tx
      .update(serviceTypes)
      .set({ labelPresetId })
      .where(and(eq(serviceTypes.id, serviceTypeId), eq(serviceTypes.businessId, actor.businessId)))
      .returning({ id: serviceTypes.id });
    if (!row) throw new NotFoundError();
    await audit.record(tx, actor, 'service_type.label', 'service_type', serviceTypeId, undefined, {
      labelPresetId,
    });
  });
}

/** What to print for a ticket, using the label size of its service type. */
export async function getLabelData(
  actor: ActorContext,
  ticketId: string,
): Promise<{ data: LabelData; preset: LabelPreset; ticketNumber: string }> {
  await assertCanOnTicket(actor, 'label.print', ticketId);
  const tagUrl = await getTagUrl(actor, ticketId);
  if (!tagUrl) throw new ConflictError('QZ_TAG_REVOKED', STRINGS.errors.QZ_TAG_REVOKED);

  const { ticket, preset } = await withActor(actor, async (tx) => {
    const [ticket] = await tx
      .select({
        ticketNumber: tickets.ticketNumber,
        itemType: tickets.itemType,
        itemBrand: tickets.itemBrand,
        itemModel: tickets.itemModel,
        itemIdentifier: tickets.itemIdentifier,
        expectedDate: tickets.expectedDate,
        createdAt: tickets.createdAt,
        customerName: customers.fullName,
        labelPresetId: serviceTypes.labelPresetId,
      })
      .from(tickets)
      .innerJoin(serviceTypes, eq(serviceTypes.id, tickets.serviceTypeId))
      .leftJoin(customers, eq(customers.id, tickets.customerId))
      .where(and(eq(tickets.id, ticketId), eq(tickets.businessId, actor.businessId)));
    if (!ticket) throw new NotFoundError();
    return { ticket, preset: await findPreset(tx, actor, ticket.labelPresetId) };
  });

  const [{ timezone }, branding, qrSvg] = await Promise.all([
    getBusiness(actor),
    getBranding(actor.businessId),
    QRCode.toString(tagUrl, { type: 'svg', errorCorrectionLevel: 'M', margin: 2 }),
  ]);

  return {
    ticketNumber: ticket.ticketNumber,
    preset,
    data: {
      tagUrl,
      qrSvg,
      values: {
        ticket_number: ticket.ticketNumber,
        item_summary: [ticket.itemType, ticket.itemBrand, ticket.itemModel].filter(Boolean).join(' '),
        item_identifier: ticket.itemIdentifier,
        // The calendar day in the shop, not in UTC.
        received_date: formatDate(toZonedInput(ticket.createdAt, timezone).slice(0, 10)),
        expected_date: ticket.expectedDate ? formatDate(ticket.expectedDate) : null,
        business_name: branding.name,
        business_phone: branding.phone,
        customer_name: ticket.customerName,
      },
    },
  };
}
