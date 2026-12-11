/**
 * The staff phone app's answer shapes (cue-zone-mobile `src/api/types.ts`, PLAN mobile §5 and MQ9). These only
 * rename and trim what the services return; every decision stays in the services.
 */
import type { TicketRecords } from '@/server/services/records';
import type { TimelineEntry } from '@/server/services/tickets';
import type { Note } from '@/server/services/notes';
import type { Photo } from '@/server/services/photos';
import type { TicketState } from '@/server/services/workflow';
import { lineTotalMinor } from '@/shared/domain/estimate';

type Row = { id: string; createdAt: Date; byName: string | null };

const entry = (row: Row, text: string) => ({
  id: row.id,
  text,
  createdAt: row.createdAt,
  authorName: row.byName,
});

const itemName = (item: { itemType: string; brand: string | null; model: string | null }) =>
  [item.itemType, item.brand, item.model].filter(Boolean).join(' ');

export function toAppRecords(records: TicketRecords, taxRateBp: number) {
  const estimate = records.estimate.current;
  const inspection = records.inspection.current;
  const approval = records.approval.current;
  const handover = records.handover[0]?.current ?? null;
  return {
    canAdd: records.canAdd,
    inspection: inspection ? entry(inspection, inspection.findings) : null,
    estimate: estimate
      ? {
          id: estimate.id,
          currency: estimate.currency,
          subtotalMinor: estimate.subtotalMinor,
          taxRateBp: estimate.taxRateBp,
          taxMinor: estimate.taxMinor,
          amountMinor: estimate.amountMinor,
          notes: estimate.notes,
          createdAt: estimate.createdAt,
          lines: estimate.lines.map((line) => ({
            kind: line.kind,
            description: line.description,
            quantity: line.quantity,
            unitPriceMinor: line.unitPriceMinor,
            totalMinor: lineTotalMinor(line.quantity, line.unitPriceMinor),
          })),
        }
      : null,
    approval: approval ? { ...entry(approval, approval.decidedByName), decision: approval.decision } : null,
    repair: records.repair.map(({ current }) => entry(current, current.notes)),
    test: records.test.map(({ current }) => ({
      ...entry(current, current.notes ?? ''),
      outcome: current.outcome,
    })),
    handover: handover ? entry(handover, handover.collectedByName) : null,
    handoverItems: records.handoverItems.map((item) => ({
      itemId: item.id,
      name: itemName(item),
      checked: item.checked,
      via: item.method === 'scan' ? 'scan' : item.method === 'manual' ? 'hand' : null,
    })),
    atApprovalStep: records.atApprovalStep,
    taxRateBp,
  };
}

export const toAppTimeline = (entries: TimelineEntry[]) =>
  entries.map((e) => ({
    id: e.id,
    type: e.type,
    detail: e.detail,
    actorName: e.actorName,
    occurredAt: e.at,
  }));

/** Newest first, as the phone lists them. */
export const toAppNotes = (notes: Note[]) =>
  notes
    .map((n) => ({
      id: n.id,
      body: n.body,
      isInternal: n.isInternal,
      authorName: n.authorName,
      createdAt: n.createdAt,
    }))
    .reverse();

export const toAppPhoto = (p: Photo) => ({ id: p.id, kind: p.kind, url: p.url, createdAt: p.createdAt });

export const toAppState = (s: TicketState) => ({
  id: s.id,
  stageKey: s.stageKey,
  version: s.version,
  onHold: s.onHold,
  closedAt: s.closedAt,
});

export { itemName };
