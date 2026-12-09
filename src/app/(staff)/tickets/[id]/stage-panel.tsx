import type { TicketRecords } from '@/server/services/records';
import type { TicketDetail } from '@/server/services/tickets';
import type { AvailableTransition } from '@/server/services/workflow';
import { formatDateTime, toZonedInput } from '@/shared/domain/dates';
import { formatMoney, minorDigits } from '@/shared/domain/money';
import { can, type PermissionSubject, type Resource } from '@/shared/permissions/can';
import { STRINGS } from '@/shared/strings/en';
import { ApprovalForm, EstimateForm, InspectionForm } from './record-forms';
import type { RecordView } from './records-panel';

interface Input {
  actor: PermissionSubject;
  resource: Resource;
  ticket: TicketDetail;
  business: { timezone: string; currency: string };
  records: TicketRecords;
  transitions: AvailableTransition[];
}

/**
 * What the current step still needs written down (PLAN §10.1), and the records so far. The forms are keyed
 * by stage; the move buttons still come only from the workflow engine.
 */
export function stagePanel({ actor, resource, ticket, business, records, transitions }: Input) {
  const open = !ticket.closedAt;
  const may = (permission: 'inspection.record' | 'estimate.create' | 'approval.record') =>
    open && can(actor, permission, resource);
  const when = (date: Date) => formatDateTime(date, business.timezone);
  const meta = (row: { byName: string | null; createdAt: Date }) =>
    [row.byName, when(row.createdAt)].filter(Boolean).join(' · ');
  const target = { ticketId: ticket.id };
  const { inspection, estimate, approval } = records;

  let form: React.ReactNode = null;
  let shown = transitions;
  if (ticket.stageKey === 'inspection' && may('inspection.record') && !inspection.current) {
    form = <InspectionForm target={target} />;
  } else if (ticket.stageKey === 'estimate' && may('estimate.create') && !estimate.current) {
    form = <EstimateForm target={target} currency={business.currency} />;
  } else if (
    ticket.stageKey === 'approval' &&
    may('approval.record') &&
    estimate.current &&
    approval.current?.estimateId !== estimate.current.id
  ) {
    const asked = estimate.current;
    // The form offers these moves itself, so they are not repeated as buttons.
    shown = transitions.filter((t) => t.approvalDecision === null);
    form = (
      <div className="flex flex-col gap-3">
        <div className="rounded-xl bg-muted p-3">
          <p className="text-sm text-muted-foreground">{STRINGS.records.estimate}</p>
          <p className="text-2xl font-semibold tabular-nums">
            {formatMoney(asked.amountMinor, asked.currency)}
          </p>
          {asked.notes ? <p className="whitespace-pre-wrap">{asked.notes}</p> : null}
        </div>
        <ApprovalForm
          key={asked.id}
          target={target}
          defaults={{
            decidedByName: ticket.customerName ?? '',
            decidedAt: toZonedInput(new Date(), business.timezone),
          }}
          next={{
            estimateId: asked.id,
            stageKey: ticket.stageKey,
            version: ticket.version,
            moves: transitions.filter((t) => !t.blockedBy.some((b) => b.code === 'on_hold')),
          }}
        />
      </div>
    );
  }

  const view: RecordView[] = [];
  if (inspection.current) {
    const version = (r: NonNullable<typeof inspection.current>) => ({
      id: r.id,
      title: r.findings,
      text: null,
      meta: meta(r),
    });
    view.push({
      heading: STRINGS.records.inspection,
      current: version(inspection.current),
      previous: inspection.previous.map(version),
      edit: may('inspection.record') ? { kind: 'inspection', findings: inspection.current.findings } : null,
    });
  }
  if (estimate.current) {
    const version = (r: NonNullable<typeof estimate.current>) => ({
      id: r.id,
      title: formatMoney(r.amountMinor, r.currency),
      text: r.notes,
      meta: meta(r),
    });
    const { amountMinor, currency, notes } = estimate.current;
    const digits = minorDigits(currency);
    view.push({
      heading: STRINGS.records.estimate,
      current: version(estimate.current),
      previous: estimate.previous.map(version),
      edit: may('estimate.create')
        ? {
            kind: 'estimate',
            amount: (amountMinor / 10 ** digits).toFixed(digits),
            currency,
            notes: notes ?? '',
          }
        : null,
    });
  }
  // A decision about an older price says nothing about the new one.
  if (approval.current && approval.current.estimateId === estimate.current?.id) {
    const version = (r: NonNullable<typeof approval.current>) => ({
      id: r.id,
      title: STRINGS.records[r.decision],
      text: r.decidedByName,
      meta: [when(r.decidedAt), r.byName].filter(Boolean).join(' · '),
    });
    const { decision, decidedByName, decidedAt } = approval.current;
    view.push({
      heading: STRINGS.records.approval,
      current: version(approval.current),
      previous: approval.previous.map(version),
      edit: may('approval.record')
        ? { kind: 'approval', decision, decidedByName, decidedAt: toZonedInput(decidedAt, business.timezone) }
        : null,
    });
  }

  return { form, transitions: shown, history: { ticketId: ticket.id, records: view } };
}
