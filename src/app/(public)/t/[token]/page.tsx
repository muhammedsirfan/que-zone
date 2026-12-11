import type { Metadata } from 'next';
import Image from 'next/image';
import { CueMark } from '@/components/app/cue-mark';
import { Panel } from '@/components/app/panel';
import { isAssistantOpen } from '@/server/services/assistant';
import { getView, type TrackingView } from '@/server/services/tracking';
import { formatDate } from '@/shared/domain/dates';
import { DEFAULT_VOCABULARY, fillDeep } from '@/shared/domain/vocabulary';
import { fmt, STRINGS } from '@/shared/strings/en';
import { CallbackForm, DecisionForm, MessageForm } from './tracking-actions';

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
    <main className="flex w-full flex-1 flex-col">
      {status ? (
        <Status token={token} assistant={assistant} {...status} />
      ) : (
        <div className="mx-auto w-full max-w-lg p-4 pt-16">
          <Panel>
            <h1 className="text-xl font-semibold">{defaultText.invalidTitle}</h1>
            <p className="mt-2 text-muted-foreground">{defaultText.invalidBody}</p>
          </Panel>
        </div>
      )}
      <PoweredBy />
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
  const link =
    'inline-flex min-h-11 items-center font-medium text-primary underline-offset-4 hover:underline';
  // Buttons and links take the company's colour, as on its sign-in page. The colour is a checked #rrggbb.
  const theme = `:root { --brand-primary: ${business.color}; }`;
  return (
    <>
      <style>{theme}</style>
      <header className="border-t-4 border-primary bg-card shadow-card">
        <div className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 py-4 sm:px-6">
          {business.logoUrl ? (
            <Image
              src={business.logoUrl}
              alt=""
              width={48}
              height={48}
              unoptimized
              className="size-11 rounded-xl object-contain"
            />
          ) : (
            <span
              aria-hidden
              className="flex size-11 items-center justify-center rounded-xl bg-primary text-lg font-bold text-primary-foreground"
            >
              {business.name.slice(0, 1).toUpperCase()}
            </span>
          )}
          <p className="min-w-0 flex-1 truncate text-lg font-bold tracking-tight">{business.name}</p>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-6xl items-start gap-5 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:py-10">
        <div className="flex min-w-0 flex-col gap-5">
          {ticket ? (
            <section className="overflow-hidden rounded-2xl border bg-card shadow-card">
              <div className="bg-primary px-5 py-6 text-primary-foreground sm:px-7 sm:py-8">
                <h1 className="text-sm font-medium">{fmt(text.ticket, { number: ticket.ticketNumber })}</h1>
                <p className="mt-4 text-sm">{text.status}</p>
                <p className="text-3xl font-bold tracking-tight sm:text-4xl">{ticket.stagePublicLabel}</p>
              </div>
              <div className="p-5 sm:p-7">
                {ticket.onHold ? (
                  <p className="mb-5 rounded-xl bg-warning-surface p-4">
                    <span className="block font-semibold">{text.onHold}</span>
                    {ticket.holdReasonPublic}
                  </p>
                ) : null}
                {ticket.resolutionPublic ? <p className="mb-5">{ticket.resolutionPublic}</p> : null}
                <dl className="grid gap-4 sm:grid-cols-2">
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
              </div>
            </section>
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
              <ol className="flex flex-col">
                {ticket.timeline.map((step, index) => (
                  <li key={index} className="relative flex gap-3 pb-4 last:pb-0">
                    {index < ticket.timeline.length - 1 ? (
                      <span aria-hidden className="absolute top-4 bottom-0 left-[5px] w-px bg-border" />
                    ) : null}
                    <span
                      aria-hidden
                      className={`relative mt-1.5 size-[11px] shrink-0 rounded-full border-2 ${index === ticket.timeline.length - 1 ? 'border-primary bg-primary' : 'border-primary/50 bg-card'}`}
                    />
                    <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-3">
                      <span className="font-medium">{step.label}</span>
                      <span className="text-sm text-muted-foreground">{step.at}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </Panel>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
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

          {ticket ? (
            <Panel title={text.messageTitle}>
              {ticket.customerMessages.length > 0 ? (
                <div className="mb-4">
                  <h3 className="mb-2 text-sm font-semibold">{text.yourMessages}</h3>
                  <ul className="flex flex-col gap-2">
                    {ticket.customerMessages.map((m, i) => (
                      <li key={i} className="rounded-xl bg-muted p-3 text-sm">
                        <p className="whitespace-pre-wrap">{m.body}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {fmt(text.messageMeta, {
                            at: m.at,
                            state: m.answered ? text.messageAnswered : text.messageWaiting,
                          })}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <MessageForm token={token} text={text} />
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
        </div>
      </div>
    </>
  );
}

/** The product's quiet signature at the foot of a customer page. */
function PoweredBy() {
  return (
    <p className="mt-auto flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
      <CueMark className="size-5" />
      {STRINGS.auth.poweredBy}
    </p>
  );
}
