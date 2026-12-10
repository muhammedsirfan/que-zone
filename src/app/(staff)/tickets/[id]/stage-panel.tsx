import type { TicketRecords } from '@/server/services/records';
import type { TicketDetail } from '@/server/services/tickets';
import type { AvailableTransition } from '@/server/services/workflow';
import { formatDateTime, toZonedInput } from '@/shared/domain/dates';
import { formatMoney, minorDigits } from '@/shared/domain/money';
import { fmt } from '@/shared/strings/en';
import { getStrings } from '@/server/auth/words';
import { AddRepair } from './add-repair';
import { HandoverChecklist } from './handover-checklist';
import {
  ApprovalForm,
  EstimateForm,
  HandoverForm,
  InspectionForm,
  RepairForm,
  TestForm,
} from './record-forms';
import { EstimateRows } from '@/components/app/estimate-rows';
import type { RecordRow, RecordView } from './records-panel';

type Strings = Awaited<ReturnType<typeof getStrings>>;

interface EstimateLike {
  amountMinor: number;
  subtotalMinor: number;
  taxMinor: number;
  taxRateBp: number;
  currency: string;
  lines: { description: string; quantity: string; unitPriceMinor: number }[];
}

/** The lines, then subtotal, VAT and total. An older estimate with no lines shows only its total. */
function estimateRows(e: EstimateLike, STRINGS: Strings) {
  if (e.lines.length === 0) return [];
  const money = (minor: number) => formatMoney(minor, e.currency);
  return [
    ...e.lines.map((l) => ({
      label: `${Number(l.quantity)} × ${l.description}`,
      value: money(Math.round((Number(l.quantity) * 100 * l.unitPriceMinor) / 100)),
    })),
    { label: STRINGS.records.subtotal, value: money(e.subtotalMinor) },
    { label: fmt(STRINGS.records.taxLine, { rate: String(e.taxRateBp / 100) }), value: money(e.taxMinor) },
  ];
}

interface Input {
  ticket: TicketDetail;
  business: { timezone: string; currency: string; settings: { tax: { rateBp: number } } };
  records: TicketRecords;
  transitions: AvailableTransition[];
}

/**
 * The form for what the current step still needs written down (PLAN §10.1). The records service says what
 * this person may write; the move buttons still come only from the workflow engine.
 */
function stepForm({ ticket, business, records, transitions }: Input, STRINGS: Strings) {
  const target = { ticketId: ticket.id };
  const { canAdd, inspection, estimate, approval, repair, test, handover } = records;
  const now = () => toZonedInput(new Date(), business.timezone);
  const thisRound = (list: { thisRound: boolean }[]) => list.some((r) => r.thisRound);
  // A move waiting for a result is offered by the form itself, so it is not repeated as a button.
  const withoutResultMoves = transitions.filter((t) => t.needs === null);
  const next = {
    stageKey: ticket.stageKey,
    version: ticket.version,
    moves: transitions.filter((t) => !t.blockedBy.some((b) => b.code === 'on_hold')),
  };

  if (canAdd.inspection && !inspection.current) {
    return { form: <InspectionForm target={target} />, moves: transitions };
  }
  if (canAdd.estimate && !estimate.current) {
    return {
      form: (
        <EstimateForm target={target} currency={business.currency} taxRateBp={business.settings.tax.rateBp} />
      ),
      moves: transitions,
    };
  }
  const asked = estimate.current;
  if (canAdd.approval && asked && approval.current?.estimateId !== asked.id) {
    const form = (
      <div className="flex flex-col gap-3">
        <div className="rounded-xl bg-muted p-3">
          <p className="text-sm text-muted-foreground">{STRINGS.records.estimate}</p>
          <p className="text-2xl font-semibold tabular-nums">
            {formatMoney(asked.amountMinor, asked.currency)}
          </p>
          {asked.notes ? <p className="whitespace-pre-wrap">{asked.notes}</p> : null}
          <EstimateRows rows={estimateRows(asked, STRINGS)} />
        </div>
        <ApprovalForm
          key={asked.id}
          target={target}
          defaults={{ decidedByName: ticket.customerName ?? '', decidedAt: now() }}
          next={{ ...next, estimateId: asked.id }}
        />
      </div>
    );
    return { form, moves: withoutResultMoves };
  }
  if (records.atApprovalStep && asked && approval.current?.estimateId !== asked.id) {
    // Someone who may not write the customer's answer still sees why nothing can happen yet.
    const form = <p className="rounded-xl bg-muted p-3">{STRINGS.records.waitingForApproval}</p>;
    return { form, moves: transitions };
  }
  if (canAdd.repair) {
    const form = thisRound(repair) ? <AddRepair ticketId={ticket.id} /> : <RepairForm target={target} />;
    return { form, moves: transitions };
  }
  if (canAdd.test && !thisRound(test)) {
    return { form: <TestForm target={target} next={next} />, moves: withoutResultMoves };
  }
  if (canAdd.handover && !thisRound(handover)) {
    const form = (
      <div className="flex flex-col gap-3">
        {ticket.resolution === 'returned_unrepaired' ? (
          <p className="rounded-xl bg-warning-surface p-3 font-medium text-warning">
            {STRINGS.records.returnUnrepaired}
          </p>
        ) : null}
        <HandoverChecklist
          ticketId={ticket.id}
          items={records.handoverItems.map((item) => ({
            id: item.id,
            label: [
              [item.brand, item.model, item.itemType].filter(Boolean).join(' '),
              item.identifier ? `(${item.identifier})` : null,
            ]
              .filter(Boolean)
              .join(' '),
            position: item.position,
            checked: item.checked,
            method: item.method === 'scan' ? 'scan' : item.method === 'manual' ? 'manual' : null,
          }))}
        />
        <HandoverForm
          target={target}
          blocked={records.handoverItems.some((item) => !item.checked)}
          defaults={{ collectedByName: ticket.customerName ?? '', collectedAt: now() }}
        />
      </div>
    );
    return { form, moves: transitions };
  }
  return { form: null, moves: transitions };
}

/** Everything written down so far, as the records panel shows it. */
function recordViews({ business, records }: Input, STRINGS: Strings): RecordView[] {
  const when = (date: Date) => formatDateTime(date, business.timezone);
  const by = (row: { byName: string | null; createdAt: Date }) =>
    [row.byName, when(row.createdAt)].filter(Boolean).join(' · ');
  const { inspection, estimate, approval, repair, test, handover } = records;

  const view = <R extends { id: string }>(
    heading: string,
    current: R,
    previous: R[],
    show: (row: R) => { title: string; text: string | null; meta: string; rows?: RecordRow[] },
    edit: RecordView['edit'],
  ): RecordView => {
    const version = (row: R) => ({ id: row.id, ...show(row) });
    return { heading, current: version(current), previous: previous.map(version), edit };
  };

  const views: RecordView[] = [];
  if (inspection.current) {
    const { findings } = inspection.current;
    views.push(
      view(
        STRINGS.records.inspection,
        inspection.current,
        inspection.previous,
        (r) => ({ title: r.findings, text: null, meta: by(r) }),
        inspection.canChange ? { kind: 'inspection', findings } : null,
      ),
    );
  }
  if (estimate.current) {
    const { amountMinor, currency, notes, lines, taxRateBp } = estimate.current;
    const digits = minorDigits(currency);
    const amount = (amountMinor / 10 ** digits).toFixed(digits);
    const editLines = lines.map((l) => ({
      kind: l.kind as 'part' | 'labour' | 'other',
      description: l.description,
      quantity: String(Number(l.quantity)),
      unitPrice: (l.unitPriceMinor / 10 ** digits).toFixed(digits),
    }));
    views.push(
      view(
        STRINGS.records.estimate,
        estimate.current,
        estimate.previous,
        (r) => ({
          title: formatMoney(r.amountMinor, r.currency),
          text: r.notes,
          meta: by(r),
          rows: estimateRows(r, STRINGS),
        }),
        estimate.canChange
          ? { kind: 'estimate', lines: editLines, amount, currency, notes: notes ?? '', taxRateBp }
          : null,
      ),
    );
  }
  // A decision about an older price says nothing about the new one.
  if (approval.current && approval.current.estimateId === estimate.current?.id) {
    const { decision, decidedByName, decidedAt } = approval.current;
    const local = toZonedInput(decidedAt, business.timezone);
    views.push(
      view(
        STRINGS.records.approval,
        approval.current,
        approval.previous,
        (r) => ({
          title: STRINGS.records[r.decision],
          text: r.decidedByName,
          meta: [when(r.decidedAt), r.byName].filter(Boolean).join(' · '),
        }),
        approval.canChange ? { kind: 'approval', decision, decidedByName, decidedAt: local } : null,
      ),
    );
  }
  // Oldest first, so the work reads in the order it was done.
  for (const entry of [...repair].reverse()) {
    views.push(
      view(
        STRINGS.records.repair,
        entry.current,
        entry.previous,
        (r) => ({ title: r.notes, text: null, meta: by(r) }),
        entry.canChange ? { kind: 'repair', notes: entry.current.notes } : null,
      ),
    );
  }
  for (const entry of [...test].reverse()) {
    const { outcome, notes } = entry.current;
    views.push(
      view(
        STRINGS.records.test,
        entry.current,
        entry.previous,
        (r) => ({ title: STRINGS.records[r.outcome], text: r.notes, meta: by(r) }),
        entry.canChange ? { kind: 'test', outcome, notes: notes ?? '' } : null,
      ),
    );
  }
  for (const entry of [...handover].reverse()) {
    views.push(
      view(
        STRINGS.records.handover,
        entry.current,
        entry.previous,
        (r) => ({
          title: r.collectedByName,
          text: r.notes,
          meta: [when(r.collectedAt), r.byName].filter(Boolean).join(' · '),
        }),
        null,
      ),
    );
  }
  return views;
}

export async function stagePanel(input: Input) {
  const STRINGS = await getStrings();
  const { form, moves } = stepForm(input, STRINGS);
  return {
    form,
    transitions: moves,
    history: { ticketId: input.ticket.id, records: recordViews(input, STRINGS) },
  };
}
