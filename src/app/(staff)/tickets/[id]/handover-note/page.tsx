import type { Metadata } from 'next';
import { Fact, PrintSheet, printFormat } from '@/components/app/print-sheet';
import { getStrings } from '@/server/auth/words';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { listRecords } from '@/server/services/records';
import { getBusiness, getBranding } from '@/server/services/tenancy';
import { getTicket } from '@/server/services/tickets';
import { formatDateTime } from '@/shared/domain/dates';
import { formatMoney } from '@/shared/domain/money';
import { fmt } from '@/shared/strings/en';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.print.handoverNote };
}

/** What the customer signs off at the desk: what went back, what it cost, who took it. */
export default async function HandoverNotePage({
  params,
  searchParams,
}: PageProps<'/tickets/[id]/handover-note'>) {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  const { id } = await params;
  const format = printFormat((await searchParams).format);
  const ticket = await orNotFound(getTicket(actor, id));
  const [business, brand, records] = await Promise.all([
    getBusiness(actor),
    getBranding(actor.businessId),
    orNotFound(listRecords(actor, id)),
  ]);
  const handover = records.handover[0]?.current;
  const estimate = records.estimate.current;
  const approved = records.approval.current?.decision === 'approved';
  const money = (minor: number) => formatMoney(minor, estimate?.currency ?? business.currency);

  return (
    <PrintSheet
      format={format}
      backHref={`/tickets/${id}`}
      formatHref={(f) => `/tickets/${id}/handover-note?format=${f}`}
      brand={brand}
      title={fmt(STRINGS.print.handoverTitle, { number: ticket.ticketNumber })}
    >
      <h1 className="mb-2 text-lg font-bold">
        {STRINGS.print.handoverNote} {ticket.ticketNumber}
      </h1>
      {ticket.customerName ? <Fact label={STRINGS.print.customer}>{ticket.customerName}</Fact> : null}
      {handover ? (
        <>
          <Fact label={STRINGS.print.collectedBy}>{handover.collectedByName}</Fact>
          <Fact label={STRINGS.print.collectedAt}>
            {formatDateTime(handover.collectedAt, business.timezone)}
          </Fact>
        </>
      ) : null}
      {ticket.resolution === 'returned_unrepaired' ? (
        <p className="mt-2 font-medium">{STRINGS.print.returnedUnrepaired}</p>
      ) : null}

      <h2 className="mt-3 mb-1 font-semibold">{STRINGS.print.itemsReturned}</h2>
      <ol className="flex flex-col gap-1">
        {ticket.items.map((item) => (
          <li key={item.id} className="border-t border-black/30 pt-1 font-medium">
            {fmt(STRINGS.common.numbered, {
              n: item.position,
              text:
                [item.brand, item.model, item.itemType].filter(Boolean).join(' ') +
                (item.identifier ? ` (${item.identifier})` : ''),
            })}
          </li>
        ))}
      </ol>

      {estimate && approved && ticket.resolution !== 'returned_unrepaired' ? (
        <>
          <h2 className="mt-3 mb-1 font-semibold">{STRINGS.print.price}</h2>
          {estimate.lines.map((line) => (
            <Fact key={line.id} label={`${Number(line.quantity)} × ${line.description}`}>
              {money(Math.round(Number(line.quantity) * line.unitPriceMinor))}
            </Fact>
          ))}
          {estimate.lines.length > 0 ? (
            <>
              <Fact label={STRINGS.records.subtotal}>{money(estimate.subtotalMinor)}</Fact>
              <Fact label={fmt(STRINGS.records.taxLine, { rate: String(estimate.taxRateBp / 100) })}>
                {money(estimate.taxMinor)}
              </Fact>
            </>
          ) : null}
          <Fact label={STRINGS.records.total}>
            <strong>{money(estimate.amountMinor)}</strong>
          </Fact>
        </>
      ) : null}
      {handover?.notes ? (
        <p className="mt-3">
          {fmt(STRINGS.common.labelValue, { label: STRINGS.print.notes, value: handover.notes })}
        </p>
      ) : null}
      <div className="mt-8 border-t border-black pt-1">{STRINGS.print.signature}</div>
      <p className="mt-4 font-medium">{STRINGS.print.thanks}</p>
    </PrintSheet>
  );
}
