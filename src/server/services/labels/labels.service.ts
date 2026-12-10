import { and, asc, eq, isNull, ne } from 'drizzle-orm';
import { customers, labelPresets, memberships, serviceTypes, tickets } from '@/server/db/schema';
import { withActor, type Tx } from '@/server/db/with-actor';
import { getEnv } from '@/server/env';
import { ConflictError, NotFoundError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import { assertCan, assertCanOnTicket, type ActorContext } from '@/server/services/permissions';
import { getTagUrl } from '@/server/services/qr';
import { getBranding, getBusiness, getLogoImage } from '@/server/services/tenancy';
import { listItems } from '@/server/services/tickets';
import { formatDate, toZonedInput } from '@/shared/domain/dates';
import type { LabelField } from '@/shared/domain/enums';
import { fill } from '@/shared/domain/vocabulary';
import { labelLines } from '@/shared/labels/lines';
import { qrSvg } from '@/shared/labels/qr';
import {
  chosenSize,
  LabelPresetSchema,
  LabelPrintOptionsSchema,
  readLayout,
  resized,
  ServiceTypePresetSchema,
} from '@/shared/schemas/labels';
import { fmt, STRINGS } from '@/shared/strings/en';
import { BrowserPdfAdapter, type PrintResult } from './printer';
import { assertQrReadable } from './qr-check';
import type { LabelData, LabelPreset } from './types';

const presetColumns = {
  id: labelPresets.id,
  name: labelPresets.name,
  widthMm: labelPresets.widthMm,
  heightMm: labelPresets.heightMm,
  qrSizeMm: labelPresets.qrSizeMm,
  fields: labelPresets.fields,
  layout: labelPresets.layout,
  isDefault: labelPresets.isDefault,
};

type PresetRow = Omit<LabelPreset, 'fields' | 'layout'> & { fields: string[]; layout: unknown };

const toPreset = (row: PresetRow): LabelPreset => ({
  ...row,
  fields: row.fields as LabelField[],
  layout: readLayout(row.layout),
});

const presetIs = (actor: ActorContext, id: string) =>
  and(eq(labelPresets.id, id), eq(labelPresets.businessId, actor.businessId), isNull(labelPresets.deletedAt));

async function findPreset(tx: Tx, actor: ActorContext, id: string): Promise<LabelPreset> {
  const [row] = await tx.select(presetColumns).from(labelPresets).where(presetIs(actor, id));
  if (!row) throw new NotFoundError();
  return toPreset(row);
}

export async function listPresets(actor: ActorContext): Promise<LabelPreset[]> {
  const rows = await withActor(actor, (tx) =>
    tx
      .select(presetColumns)
      .from(labelPresets)
      .where(and(eq(labelPresets.businessId, actor.businessId), isNull(labelPresets.deletedAt)))
      .orderBy(asc(labelPresets.widthMm), asc(labelPresets.name)),
  );
  return rows.map(toPreset);
}

/** Creates a label size, or changes it when `id` is given. */
export async function upsertPreset(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const { id, ...values } = LabelPresetSchema.parse(raw);
  assertCan(actor, 'label_preset.manage');
  if (values.layout.qrLogo) assertQrReadable(sampleScanUrl());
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

/** Makes one label size the default for new service types (PLAN Q81). Exactly one is the default. */
export async function setDefaultPreset(actor: ActorContext, id: string): Promise<void> {
  assertCan(actor, 'label_preset.manage');
  await withActor(actor, async (tx) => {
    await findPreset(tx, actor, id);
    // The unique index allows one default, so clear the old one first.
    await tx
      .update(labelPresets)
      .set({ isDefault: false })
      .where(
        and(
          eq(labelPresets.businessId, actor.businessId),
          eq(labelPresets.isDefault, true),
          ne(labelPresets.id, id),
        ),
      );
    await tx.update(labelPresets).set({ isDefault: true }).where(presetIs(actor, id));
    await audit.record(tx, actor, 'label_preset.default', 'label_preset', id, undefined, {});
    await events.emit(tx, actor, 'label_preset.updated', 'label_preset', id, {});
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

export interface TicketLabels {
  ticketNumber: string;
  /** The design used, at the size printed (spec §17 item 6). */
  preset: LabelPreset;
  copies: number;
  /** How many items the ticket has; `labels` may hold fewer when some were chosen. */
  itemCount: number;
  /** Shown when the layout asks for the logo and the business has one. */
  logoUrl: string | null;
  /** One per item, in item order. Every label carries the same ticket QR. */
  labels: LabelData[];
}

/**
 * What to print for a ticket: one label per item, in the label design of its service type unless the
 * print dialog chose another design, size or items (spec §17 item 6).
 */
export async function getLabelData(
  actor: ActorContext,
  ticketId: string,
  rawOptions: unknown = {},
): Promise<TicketLabels> {
  // A hand-edited address falls back to the usual label rather than failing.
  const parsed = LabelPrintOptionsSchema.safeParse(rawOptions);
  const options = parsed.success ? parsed.data : LabelPrintOptionsSchema.parse({});
  await assertCanOnTicket(actor, 'label.print', ticketId);
  const tagUrl = await getTagUrl(actor, ticketId);
  if (!tagUrl) throw new ConflictError('QZ_TAG_REVOKED', STRINGS.errors.QZ_TAG_REVOKED);

  const { ticket, preset: design } = await withActor(actor, async (tx) => {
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
        technicianName: memberships.displayName,
        labelPresetId: serviceTypes.labelPresetId,
      })
      .from(tickets)
      .innerJoin(serviceTypes, eq(serviceTypes.id, tickets.serviceTypeId))
      .leftJoin(customers, eq(customers.id, tickets.customerId))
      .leftJoin(
        memberships,
        and(
          eq(memberships.userId, tickets.assignedTechnicianId),
          eq(memberships.businessId, tickets.businessId),
        ),
      )
      .where(and(eq(tickets.id, ticketId), eq(tickets.businessId, actor.businessId)));
    if (!ticket) throw new NotFoundError();
    return { ticket, preset: await findPreset(tx, actor, options.presetId ?? ticket.labelPresetId) };
  });
  const size = chosenSize(options);
  const preset = size ? resized(design, size) : design;

  const [business, branding, items] = await Promise.all([
    getBusiness(actor),
    getBranding(actor.businessId),
    listItems(actor, ticketId),
  ]);
  const svg = qrSvg(
    tagUrl,
    { color: preset.layout.qrColor, logo: preset.layout.qrLogo },
    preset.layout.qrLogo ? branding.logoUrl : null,
  );
  const vocabulary = business.settings.vocabulary;

  // Tickets made before M15 have no item rows; their item lives on the ticket.
  const rows = items.length
    ? items.map((item) => ({ ...item }))
    : [
        {
          itemType: ticket.itemType,
          brand: ticket.itemBrand,
          model: ticket.itemModel,
          identifier: ticket.itemIdentifier,
        },
      ];

  const shared = {
    ticket_number: ticket.ticketNumber,
    // The calendar day in the shop, not in UTC.
    received_date: formatDate(toZonedInput(ticket.createdAt, business.timezone).slice(0, 10)),
    expected_date: ticket.expectedDate ? formatDate(ticket.expectedDate) : null,
    business_name: branding.name,
    business_phone: branding.phone,
    customer_name: ticket.customerName,
    technician_name: ticket.technicianName,
  };

  const chosen = options.items ? new Set(options.items.split(',').map(Number)) : null;
  return {
    ticketNumber: ticket.ticketNumber,
    preset,
    copies: options.copies,
    itemCount: rows.length,
    logoUrl: preset.layout.showLogo ? branding.logoUrl : null,
    labels: rows.flatMap((item, index) =>
      chosen && !chosen.has(index + 1)
        ? []
        : [
            {
              tagUrl,
              qrSvg: svg,
              values: {
                ...shared,
                item_index: fmt(fill(STRINGS.labels.itemOf, vocabulary), {
                  n: index + 1,
                  total: rows.length,
                }),
                item_summary: [item.itemType, item.brand, item.model].filter(Boolean).join(' '),
                item_identifier: item.identifier,
              },
            },
          ],
    ),
  };
}

/** The ticket's labels as a PDF at the exact label size (spec §9 Labels). */
export async function renderLabelPdf(
  actor: ActorContext,
  ticketId: string,
  options: unknown = {},
): Promise<PrintResult> {
  const { ticketNumber, preset, labels, copies } = await getLabelData(actor, ticketId, options);
  const logo = preset.layout.showLogo || preset.layout.qrLogo ? await getLogoImage(actor) : null;
  return BrowserPdfAdapter.print({
    fileName: `${ticketNumber}-labels.pdf`,
    title: fmt(STRINGS.labels.pdfTitle, { number: ticketNumber }),
    size: preset,
    layout: preset.layout,
    copies,
    logo,
    labels: labels.map((label) => ({ tagUrl: label.tagUrl, lines: labelLines(preset.fields, label.values) })),
  });
}

/** A sample address as long as a real one, so the QR has the same density. */
const sampleScanUrl = () => `${getEnv().APP_BASE_URL}/s/${'x'.repeat(39)}`;

/** A made-up label for the designer's preview, in the business's words, name and logo. */
export async function getDesignerSample(
  actor: ActorContext,
): Promise<{ qrUrl: string; logoUrl: string | null; values: Record<LabelField, string | null> }> {
  assertCan(actor, 'label_preset.manage');
  const [business, branding] = await Promise.all([getBusiness(actor), getBranding(actor.businessId)]);
  const vocabulary = business.settings.vocabulary;
  const sample = STRINGS.presets.sample;
  const today = toZonedInput(new Date(), business.timezone).slice(0, 10);
  return {
    qrUrl: sampleScanUrl(),
    logoUrl: branding.logoUrl,
    values: {
      ticket_number: `${business.ticketPrefix}-000123`,
      item_index: fmt(fill(STRINGS.labels.itemOf, vocabulary), { n: 1, total: 2 }),
      item_summary: sample.item,
      item_identifier: sample.identifier,
      received_date: formatDate(today),
      expected_date: formatDate(today),
      business_name: branding.name,
      business_phone: branding.phone,
      customer_name: sample.customer,
      technician_name: sample.technician,
    },
  };
}
