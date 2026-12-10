import type { Metadata } from 'next';
import Image from 'next/image';
import { Panel } from '@/components/app/panel';
import { isAssistantOpen } from '@/server/services/assistant';
import { getView, type TrackingView } from '@/server/services/tracking';
import { formatDate } from '@/shared/domain/dates';
import { DEFAULT_VOCABULARY, fillDeep } from '@/shared/domain/vocabulary';
import { fmt, STRINGS } from '@/shared/strings/en';
import { CallbackForm, DecisionForm } from './tracking-actions';

export const metadata: Metadata = {
  title: fillDeep(STRINGS, DEFAULT_VOCABULARY).publicStatus.title,
  robots: { index: false },
};
export const dynamic = 'force-dynamic';

const defaultText = fillDeep(STRINGS.publicStatus, DEFAULT_VOCABULARY);

export default async function TagPage({ params }: PageProps<'/t/[token]'>) {
  const { token } = await params;
  const status = await getView(token);
  // The chat needs a plan with AI chat, the call the voice agent; both need a Gemini key (M31, M34).
  const assistant = status?.ticket
    ? {
        chat: await isAssistantOpen(token, 'chat'),
        call: status.ticket.voiceCall && (await isAssistantOpen(token, 'voice')),
      }
    : { chat: false, call: false };

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
      {status ? (
        <Status token={token} assistant={assistant} {...status} />
      ) : (
        <Panel>
          <h1 className="text-xl font-semibold">{defaultText.invalidTitle}</h1>
          <p className="mt-2 text-muted-foreground">{defaultText.invalidBody}</p>
        </Panel>
      )}
    </main>
  );
}

function Status({
  token,
  assistant,
  business,
  ticket,
  vocabulary,
}: TrackingView & { token: string; assistant: { chat: boolean; call: boolean } }) {
  const text = fillDeep(STRINGS.publicStatus, vocabulary);
  const { phone, email, address, website } = business;
  const link = 'inline-flex min-h-11 items-center underline';
  // Buttons and links take the company's colour, as on its sign-in page. The colour is a checked #rrggbb.
  const theme = `:root { --brand-primary: ${business.color}; }`;
  return (
    <>
      <style>{theme}</style>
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

      {ticket?.estimate ? (
        <Panel title={text.estimate}>
          <table className="w-full text-sm">
            <tbody>
              {ticket.estimate.lines.map((line, index) => (
                <tr key={index}>
                  <td className="py-1 pr-2">
                    {line.description}
                    {line.quantity !== '1' ? ` × ${line.quantity}` : ''}
                  </td>
                  <td className="py-1 text-right tabular-nums">{line.lineTotal}</td>
                </tr>
              ))}
              {ticket.estimate.lines.length > 0 ? (
                <tr>
                  <td className="py-1 pr-2 text-muted-foreground">{text.subtotal}</td>
                  <td className="py-1 text-right tabular-nums">{ticket.estimate.subtotal}</td>
                </tr>
              ) : null}
              {ticket.estimate.tax ? (
                <tr>
                  <td className="py-1 pr-2 text-muted-foreground">
                    {fmt(text.tax, { rate: ticket.estimate.taxRatePercent ?? '' })}
                  </td>
                  <td className="py-1 text-right tabular-nums">{ticket.estimate.tax}</td>
                </tr>
              ) : null}
              <tr className="font-semibold">
                <td className="border-t py-2 pr-2">{text.total}</td>
                <td className="border-t py-2 text-right tabular-nums">{ticket.estimate.total}</td>
              </tr>
            </tbody>
          </table>
          {ticket.estimate.notes ? (
            <p className="mt-2 whitespace-pre-wrap text-sm">
              <span className="mr-1 text-muted-foreground">{text.estimateNotes}</span>
              {ticket.estimate.notes}
            </p>
          ) : null}
          {ticket.estimate.decision === 'approved' ? (
            <p className="mt-3 font-medium">{text.approved}</p>
          ) : null}
          {ticket.estimate.decision === 'rejected' ? (
            <p className="mt-3 font-medium">{text.rejected}</p>
          ) : null}
          {ticket.estimate.canDecide ? (
            <DecisionForm
              token={token}
              estimateId={ticket.estimate.id}
              total={ticket.estimate.total}
              text={text}
            />
          ) : null}
        </Panel>
      ) : null}

      {ticket && ticket.notes.length > 0 ? (
        <Panel title={text.notes}>
          <ul className="flex flex-col gap-3">
            {ticket.notes.map((note, index) => (
              <li key={index}>
                <p className="whitespace-pre-wrap">{note.body}</p>
                <p className="text-xs text-muted-foreground">{note.at}</p>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      {ticket && ticket.timeline.length > 0 ? (
        <Panel title={text.timeline}>
          <ol className="flex flex-col gap-2">
            {ticket.timeline.map((step, index) => (
              <li key={index} className="flex justify-between gap-3">
                <span>{step.label}</span>
                <span className="text-sm text-muted-foreground">{step.at}</span>
              </li>
            ))}
          </ol>
        </Panel>
      ) : null}

      {ticket ? (
        <Panel title={text.callbackTitle}>
          {ticket.callbackRequested ? (
            <p>{text.callbackAlready}</p>
          ) : (
            <CallbackForm token={token} text={text} />
          )}
          {assistant.call || assistant.chat ? (
            <div className="mt-3 flex flex-col">
              {assistant.call ? (
                <a href={`/t/${token}/call`} className={link}>
                  {STRINGS.voice.webCallLink}
                </a>
              ) : null}
              {assistant.chat ? (
                <a href={`/t/${token}/chat`} className={link}>
                  {STRINGS.assistant.chatLink}
                </a>
              ) : null}
            </div>
          ) : null}
        </Panel>
      ) : null}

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
