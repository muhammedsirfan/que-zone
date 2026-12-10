import type { Metadata } from 'next';
import { Fact, PrintSheet, printFormat } from '@/components/app/print-sheet';
import { getStrings } from '@/server/auth/words';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { listPresets } from '@/server/services/labels';
import { getTrackingUrl } from '@/server/services/qr';
import { qrSvg } from '@/shared/labels/qr';
import { getBusiness, getBranding } from '@/server/services/tenancy';
import { getTicket } from '@/server/services/tickets';
import { formatDate, formatDateTime } from '@/shared/domain/dates';
import { fmt } from '@/shared/strings/en';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.print.receipt };
}

/** What the customer takes home when they leave the item (spec §8). */
export default async function ReceiptPage({ params, searchParams }: PageProps<'/tickets/[id]/receipt'>) {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  const { id } = await params;
  const format = printFormat((await searchParams).format);
  const ticket = await orNotFound(getTicket(actor, id));
  const [business, brand, trackingUrl, presets] = await Promise.all([
    getBusiness(actor),
    getBranding(actor.businessId),
    getTrackingUrl(actor, id),
    listPresets(actor),
  ]);
  // The customer's QR carries the same branding as the company's default label (spec §17 item 7).
  const style = (presets.find((p) => p.isDefault) ?? presets[0])?.layout;
  const qrLogo = !!style?.qrLogo && !!brand.logoUrl;
  const tracking = trackingUrl
    ? {
        svg: qrSvg(
          trackingUrl,
          { color: style?.qrColor ?? '#000000', logo: qrLogo },
          qrLogo ? brand.logoUrl : null,
        ),
      }
    : null;

  return (
    <PrintSheet
      format={format}
      backHref={`/tickets/${id}`}
      formatHref={(f) => `/tickets/${id}/receipt?format=${f}`}
      brand={brand}
      title={fmt(STRINGS.print.receiptTitle, { number: ticket.ticketNumber })}
    >
      <h1 className="mb-2 text-lg font-bold">
        {STRINGS.print.receipt} {ticket.ticketNumber}
      </h1>
      <Fact label={STRINGS.print.received}>{formatDateTime(ticket.createdAt, business.timezone)}</Fact>
      {ticket.expectedDate ? (
        <Fact label={STRINGS.print.expected}>{formatDate(ticket.expectedDate)}</Fact>
      ) : null}
      {ticket.customerName ? <Fact label={STRINGS.print.customer}>{ticket.customerName}</Fact> : null}

      <h2 className="mt-3 mb-1 font-semibold">{STRINGS.print.itemsReceived}</h2>
      <ol className="flex flex-col gap-2">
        {ticket.items.map((item) => (
          <li key={item.id} className="border-t border-black/30 pt-1">
            <p className="font-medium">
              {fmt(STRINGS.common.numbered, {
                n: item.position,
                text:
                  [item.brand, item.model, item.itemType].filter(Boolean).join(' ') +
                  (item.identifier ? ` (${item.identifier})` : ''),
              })}
            </p>
            {item.accessories.length ? (
              <p>
                {fmt(STRINGS.common.labelValue, {
                  label: STRINGS.print.accessories,
                  value: item.accessories.join(', '),
                })}
              </p>
            ) : null}
            {item.conditionNotes ? (
              <p>
                {fmt(STRINGS.common.labelValue, {
                  label: STRINGS.print.condition,
                  value: item.conditionNotes,
                })}
              </p>
            ) : null}
            {item.problem ? (
              <p>{fmt(STRINGS.common.labelValue, { label: STRINGS.print.problem, value: item.problem })}</p>
            ) : null}
          </li>
        ))}
      </ol>
      {tracking ? (
        <div className="mt-4 flex items-center gap-3 border-t border-black/30 pt-3">
          <div
            aria-hidden
            className="size-24 shrink-0 [&>svg]:size-full"
            dangerouslySetInnerHTML={{ __html: tracking.svg }}
          />
          <p>{STRINGS.print.trackYourRepair}</p>
        </div>
      ) : null}
      <p className="mt-4">{STRINGS.print.keep}</p>
      <p className="mt-2 font-medium">{STRINGS.print.thanks}</p>
    </PrintSheet>
  );
}
