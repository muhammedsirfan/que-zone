import type { Metadata } from 'next';
import { AlertTriangle, ArrowLeft, CheckCircle2, Printer } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { Panel } from '@/components/app/panel';
import { StageTrack } from '@/components/app/stage-track';
import { stageTone } from '@/components/app/stage-tone';
import { TicketTag } from '@/components/app/ticket-tag';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { listNotes } from '@/server/services/notes';
import { listFields } from '@/server/services/fields';
import { getSignature, listPhotos } from '@/server/services/photos';
import { getTagUrl, getTrackingUrl } from '@/server/services/qr';
import { listCallbacks } from '@/server/services/tracking';
import { listRecords } from '@/server/services/records';
import { getBusiness } from '@/server/services/tenancy';
import { getTicket, getTimeline } from '@/server/services/tickets';
import { listTechnicians } from '@/server/services/users';
import { getAvailableTransitions, listStages } from '@/server/services/workflow';
import { formatDate, formatDateTime, isOverdue, toZonedInput } from '@/shared/domain/dates';
import { formatFieldValue } from '@/shared/schemas/fields';
import { itemTitle } from '@/shared/domain/items';
import { formatPhone } from '@/shared/domain/phone';
import { can, scopeOf } from '@/shared/permissions/can';
import { fmt } from '@/shared/strings/en';
import { getStrings } from '@/server/auth/words';
import { FieldsEditor } from './fields-editor';
import { ItemsPanel } from './items-panel';
import { NextStep } from './next-step';
import { NotesSection } from './notes-section';
import { PhotoGrid } from './photo-grid';
import { PhotoUploader } from './photo-uploader';
import { RecordsPanel } from './records-panel';
import { stagePanel } from './stage-panel';
import { TagPanel } from './tag-panel';
import { TrackingPanel } from './tracking-panel';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.tickets.title };
}

/** A label and its value side by side. Nothing at all when there is no value. */
function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  if (!value) return null;
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words whitespace-pre-wrap">{value}</dd>
    </>
  );
}

const DETAILS = 'grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm';

export default async function TicketPage({ params, searchParams }: PageProps<'/tickets/[id]'>) {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  const { id } = await params;
  const ticket = await orNotFound(getTicket(actor, id));
  const business = await getBusiness(actor);
  const resource = { type: 'ticket', assignedTechnicianId: ticket.assignedTechnicianId } as const;
  const when = (date: Date) => formatDateTime(date, business.timezone);
  const [photos, notes, timeline] = [
    await listPhotos(actor, id),
    await listNotes(actor, id),
    await getTimeline(actor, id),
  ];
  const signature = await getSignature(actor, id);
  const query = await searchParams;
  const photoFailed = query.photos === 'failed';
  const justCreated = query.new === '1';
  const mayUpdate = can(actor, 'ticket.update', resource);
  const fieldDefinitions =
    mayUpdate && ticket.editWindow.edit ? await listFields(actor, ticket.serviceTypeId) : [];
  const [firstItem, ...otherItems] = ticket.items;

  const steps = (await listStages(actor)).filter(
    (stage) => stage.serviceTypeId === ticket.serviceTypeId && !stage.closesOnEnter,
  );
  const visited = new Set(
    timeline.filter((e) => e.type === 'created' || e.type === 'stage_changed').map((e) => e.detail ?? ''),
  );
  const closed = !!ticket.closedAt;
  const mayAssign = can(actor, 'ticket.assign', resource);
  const records = await listRecords(actor, id);
  const transitions = await getAvailableTransitions(actor, id);
  const panel = await stagePanel({ ticket, business, records, transitions });
  const canPrint = can(actor, 'label.print', resource);
  const canManageTag = can(actor, 'qr.manage', resource);
  const tag =
    canPrint || canManageTag
      ? {
          off: (await getTagUrl(actor, id)) === null,
          canPrint,
          canManage: canManageTag,
          // The handover note only means something once the item is going back.
          handoverNote: ticket.stageKey === 'handover' || !!ticket.closedAt,
        }
      : null;
  const trackingLink = await getTrackingUrl(actor, id);
  const callbacks = await listCallbacks(actor, id);

  return (
    <div className="flex flex-col gap-4">
      <Link
        href="/tickets"
        className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {STRINGS.tickets.back}
      </Link>

      <Panel>
        <div className="flex flex-wrap items-center gap-2">
          <h1>
            <TicketTag number={ticket.ticketNumber} large />
          </h1>
          <Badge className={stageTone(ticket.stageKey).pill}>{ticket.stageName}</Badge>
          {isOverdue(
            ticket.expectedDate,
            !!ticket.closedAt,
            toZonedInput(new Date(), business.timezone).slice(0, 10),
          ) ? (
            <Badge variant="outline" className="border-destructive/40 text-destructive">
              <AlertTriangle aria-hidden />
              {STRINGS.tickets.overdue}
            </Badge>
          ) : null}
          {ticket.priority === 'normal' ? null : (
            <Badge variant="outline">{STRINGS.priority[ticket.priority]}</Badge>
          )}
          {ticket.resolution ? (
            <Badge variant="outline">{STRINGS.resolution[ticket.resolution]}</Badge>
          ) : null}
        </div>
        <p className="mt-4 text-2xl font-semibold tracking-tight">
          {firstItem ? itemTitle(firstItem) : ticket.itemType}
          {otherItems.length > 0 ? (
            <span className="ml-2 text-base font-normal text-muted-foreground">
              {fmt(STRINGS.items.more, { n: otherItems.length })}
            </span>
          ) : null}
        </p>
        <p className="mb-4 whitespace-pre-wrap text-muted-foreground">{ticket.problemDescription}</p>
        {steps.some((step) => step.key === ticket.stageKey) ? (
          <StageTrack steps={steps} currentKey={ticket.stageKey} closed={closed} visited={visited} />
        ) : (
          <p className="rounded-xl bg-muted p-3 font-medium">{STRINGS.progress.cancelled}</p>
        )}
      </Panel>

      {justCreated && tag?.canPrint && !tag.off ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-success/40 bg-success-surface px-4 py-3"
        >
          <CheckCircle2 aria-hidden className="size-5 shrink-0 text-success" />
          <p className="min-w-0 flex-1 text-sm">
            <span className="font-medium">
              {fmt(STRINGS.tickets.createdTitle, { number: ticket.ticketNumber })}
            </span>{' '}
            {fmt(STRINGS.tickets.createdPrint, { n: ticket.items.length })}
          </p>
          <Link href={`/tickets/${id}/label`} className={buttonVariants({ className: 'h-11 gap-2 px-5' })}>
            <Printer aria-hidden className="size-4" />
            {STRINGS.tag.print}
          </Link>
          <Link href={`/tickets/${id}`} className={buttonVariants({ variant: 'ghost', className: 'h-11' })}>
            {STRINGS.tickets.createdLater}
          </Link>
        </div>
      ) : null}

      {photoFailed ? (
        <p role="alert" className="text-sm text-destructive">
          {STRINGS.intake.photoFailed}
        </p>
      ) : null}

      {/* Phone order: next step, customer and item, then the rest. Wide screens put details at the side. */}
      <div className="grid items-start gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0">
          <NextStep
            ticketId={id}
            stageKey={ticket.stageKey}
            version={ticket.version}
            closed={closed}
            hold={
              ticket.onHold && ticket.holdReason
                ? { reason: STRINGS.holdReason[ticket.holdReason], note: ticket.holdNote }
                : null
            }
            transitions={panel.transitions}
            form={panel.form}
            canHold={!closed && ticket.stageAllowsHold && can(actor, 'ticket.hold', resource)}
            assignment={
              mayAssign
                ? { current: ticket.assignedTechnicianId, technicians: await listTechnicians(actor) }
                : null
            }
          />
        </div>

        <aside className="flex flex-col gap-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <Panel title={STRINGS.tickets.customer}>
            <dl className={DETAILS}>
              <Detail
                label={STRINGS.customers.fullName}
                value={
                  scopeOf(actor, 'customer.read') === 'all' && ticket.customerId ? (
                    <Link href={`/customers/${ticket.customerId}`} className="text-primary underline">
                      {ticket.customerName}
                    </Link>
                  ) : (
                    ticket.customerName
                  )
                }
              />
              <Detail
                label={STRINGS.customers.phone}
                value={
                  ticket.customerPhone ? (
                    <a href={`tel:${ticket.customerPhone}`} className="text-primary underline">
                      {formatPhone(ticket.customerPhone)}
                    </a>
                  ) : null
                }
              />
              <Detail label={STRINGS.customers.emailLabel} value={ticket.customerEmail} />
              <Detail
                label={STRINGS.customers.language}
                value={ticket.customerLanguage ? STRINGS.language[ticket.customerLanguage] : null}
              />
            </dl>
          </Panel>

          {tag ? <TagPanel ticketId={id} {...tag} /> : null}

          <Panel title={STRINGS.tickets.details}>
            <dl className={DETAILS}>
              <Detail label={STRINGS.tickets.serviceType} value={ticket.serviceTypeName} />
              <Detail
                label={STRINGS.tickets.technician}
                value={ticket.technicianName ?? STRINGS.tickets.unassigned}
              />
              <Detail label={STRINGS.tickets.created} value={when(ticket.createdAt)} />
              <Detail
                label={STRINGS.tickets.expected}
                value={ticket.expectedDate ? formatDate(ticket.expectedDate) : null}
              />
              {ticket.customFields.map((field) => (
                <Detail key={field.key} label={field.label} value={formatFieldValue(field.value)} />
              ))}
            </dl>
            {fieldDefinitions.length > 0 ? (
              <FieldsEditor
                ticketId={id}
                version={ticket.version}
                definitions={fieldDefinitions}
                values={ticket.storedFields}
              />
            ) : null}
          </Panel>

          <TrackingPanel
            ticketId={id}
            link={trackingLink}
            canManage={canManageTag}
            canMarkDone={mayUpdate}
            callbacks={callbacks}
            canEmail={mayUpdate}
          />
        </aside>

        <div className="flex min-w-0 flex-col gap-4">
          <Panel title={STRINGS.items.title}>
            <ItemsPanel
              ticketId={id}
              version={ticket.version}
              items={ticket.items}
              identifierLabel={ticket.itemIdentifierLabel}
              canEdit={mayUpdate && ticket.editWindow.edit}
              canRemove={mayUpdate && ticket.editWindow.remove}
              locked={mayUpdate && !closed && !ticket.editWindow.edit}
            />
          </Panel>

          <RecordsPanel {...panel.history} />

          <Panel title={STRINGS.photos.title}>
            <PhotoGrid
              ticketId={id}
              photos={photos.map((photo) => ({ id: photo.id, url: photo.url }))}
              canRemove={mayUpdate}
            />
            {signature ? (
              <figure className="mt-4">
                <figcaption className="mb-1 text-sm text-muted-foreground">
                  {STRINGS.photos.signature}
                </figcaption>
                <Image
                  src={signature.url}
                  alt={STRINGS.photos.signature}
                  width={320}
                  height={120}
                  unoptimized
                  className="h-24 w-auto rounded-lg border bg-white"
                />
              </figure>
            ) : null}
            {business.featureFlags.photoUpload && can(actor, 'photo.upload', resource) ? (
              <div className="mt-3">
                <PhotoUploader ticketId={id} maxLongEdge={business.settings.photo.maxLongEdgePx} />
              </div>
            ) : null}
          </Panel>

          <Panel title={STRINGS.notes.title}>
            <NotesSection
              ticketId={id}
              canAdd={can(actor, 'note.create', resource)}
              notes={notes.map((note) => ({
                id: note.id,
                body: note.body,
                isInternal: note.isInternal,
                meta: [note.authorName, when(note.createdAt)].filter(Boolean).join(' · '),
                mine: note.authorUserId === actor.userId,
                previous: note.previous.map((p) => ({ id: p.id, body: p.body, meta: when(p.createdAt) })),
              }))}
            />
          </Panel>

          <Panel title={STRINGS.timeline.title}>
            <ol className="flex flex-col gap-3 border-l-2 pl-4">
              {[...timeline].reverse().map((entry) => (
                <li key={`${entry.type}-${entry.id}`} className="text-sm">
                  <span className="font-medium">
                    {fmt(STRINGS.timeline[entry.type], { detail: entry.detail ?? STRINGS.common.none })}
                  </span>{' '}
                  {entry.actorName ? fmt(STRINGS.timeline.by, { name: entry.actorName }) : null}
                  {entry.reason ? <span className="block">{entry.reason}</span> : null}
                  <span className="block text-muted-foreground">{when(entry.at)}</span>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>
    </div>
  );
}
