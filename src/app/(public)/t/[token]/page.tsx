import type { Metadata } from 'next';
import Image from 'next/image';
import { redirect } from 'next/navigation';
import { Panel } from '@/components/app/panel';
import { tryGetActorContext } from '@/server/auth/actor';
import { ForbiddenError, NotFoundError } from '@/server/lib/errors';
import { getPublicStatus, resolveToken, type PublicTicketStatus } from '@/server/services/qr';
import { getTicket } from '@/server/services/tickets';
import { formatDate } from '@/shared/domain/dates';
import { DEFAULT_VOCABULARY, fillDeep } from '@/shared/domain/vocabulary';
import { fmt, STRINGS } from '@/shared/strings/en';

export const metadata: Metadata = { title: fillDeep(STRINGS, DEFAULT_VOCABULARY).publicStatus.title };
export const dynamic = 'force-dynamic';

const defaultText = fillDeep(STRINGS.publicStatus, DEFAULT_VOCABULARY);

/** The ticket page for this visitor, if they are staff who may open it. */
async function staffTicketPath(token: string): Promise<string | null> {
  const actor = await tryGetActorContext();
  const found = actor && (await resolveToken(token));
  if (!found || found.businessId !== actor.businessId) return null;
  try {
    await getTicket(actor, found.ticketId);
    return `/tickets/${found.ticketId}`;
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) return null;
    throw error;
  }
}

export default async function TagPage({ params }: PageProps<'/t/[token]'>) {
  const { token } = await params;
  const path = await staffTicketPath(token);
  if (path) redirect(path);
  const status = await getPublicStatus(token);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
      {status ? (
        <Status {...status} />
      ) : (
        <Panel>
          <h1 className="text-xl font-semibold">{defaultText.invalidTitle}</h1>
          <p className="mt-2 text-muted-foreground">{defaultText.invalidBody}</p>
        </Panel>
      )}
    </main>
  );
}

function Status({ business, ticket, vocabulary }: PublicTicketStatus) {
  const text = fillDeep(STRINGS.publicStatus, vocabulary);
  const { phone, email, address, website } = business;
  const link = 'inline-flex min-h-11 items-center underline';
  return (
    <>
      <header className="flex items-center gap-3 border-b-4 pb-3" style={{ borderColor: business.color }}>
        {business.logoUrl ? (
          <Image src={business.logoUrl} alt="" width={48} height={48} unoptimized className="rounded-lg" />
        ) : null}
        <p className="text-xl font-semibold">{business.name}</p>
      </header>

      {ticket ? (
        <Panel>
          <h1 className="text-sm text-muted-foreground">
            {fmt(text.ticket, { number: ticket.ticketNumber })}
          </h1>
          <p className="mt-3 text-sm text-muted-foreground">{text.status}</p>
          <p className="text-3xl font-semibold tracking-tight">{ticket.stagePublicLabel}</p>
          {ticket.onHold ? (
            <p className="mt-3 rounded-xl bg-muted p-3">
              <span className="block font-semibold">{text.onHold}</span>
              {ticket.holdReasonPublic}
            </p>
          ) : null}
          {ticket.resolutionPublic ? <p className="mt-3">{ticket.resolutionPublic}</p> : null}
          <dl className="mt-4 flex flex-col gap-3">
            {ticket.itemSummary ? (
              <div>
                <dt className="text-sm text-muted-foreground">{text.item}</dt>
                <dd>{ticket.itemSummary}</dd>
              </div>
            ) : null}
            {ticket.fields.map((field) => (
              <div key={field.label}>
                <dt className="text-sm text-muted-foreground">{field.label}</dt>
                <dd>{field.value}</dd>
              </div>
            ))}
            {ticket.expectedDate ? (
              <div>
                <dt className="text-sm text-muted-foreground">{text.expected}</dt>
                <dd>{formatDate(ticket.expectedDate)}</dd>
              </div>
            ) : null}
          </dl>
        </Panel>
      ) : (
        <Panel>
          <p>{text.unavailable}</p>
        </Panel>
      )}

      {phone || email || address || website ? (
        <Panel title={text.contact}>
          <ul className="flex flex-col">
            {phone ? (
              <li>
                <a href={`tel:${phone.replaceAll(' ', '')}`} className={link}>
                  {phone}
                </a>
              </li>
            ) : null}
            {email ? (
              <li>
                <a href={`mailto:${email}`} className={link}>
                  {email}
                </a>
              </li>
            ) : null}
            {website?.startsWith('http') ? (
              <li>
                <a href={website} rel="noreferrer" className={link}>
                  {website}
                </a>
              </li>
            ) : null}
            {address ? <li className="whitespace-pre-wrap">{address}</li> : null}
          </ul>
        </Panel>
      ) : null}
    </>
  );
}
