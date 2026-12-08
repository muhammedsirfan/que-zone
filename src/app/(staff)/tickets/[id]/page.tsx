import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { listNotes } from '@/server/services/notes';
import { listPhotos } from '@/server/services/photos';
import { getBusiness } from '@/server/services/tenancy';
import { getTicket, getTimeline } from '@/server/services/tickets';
import { formatDate, formatDateTime } from '@/shared/domain/dates';
import { can, scopeOf } from '@/shared/permissions/can';
import { fmt, STRINGS } from '@/shared/strings/en';
import { NotesSection } from './notes-section';
import { PhotoUploader } from './photo-uploader';

export const metadata: Metadata = { title: STRINGS.tickets.title };

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-wrap">{value || STRINGS.common.none}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default async function TicketPage({ params, searchParams }: PageProps<'/tickets/[id]'>) {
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
  const photoFailed = (await searchParams).photos === 'failed';

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-semibold">{ticket.ticketNumber}</h1>
        <Badge variant="secondary">{ticket.stageName}</Badge>
        <Badge variant="outline">{STRINGS.priority[ticket.priority]}</Badge>
      </div>
      {photoFailed ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {STRINGS.intake.photoFailed}
        </p>
      ) : null}

      <Section title={STRINGS.tickets.customer}>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-muted-foreground">{STRINGS.customers.fullName}</dt>
            <dd>
              {scopeOf(actor, 'customer.read') === 'all' && ticket.customerId ? (
                <Link href={`/customers/${ticket.customerId}`} className="underline">
                  {ticket.customerName}
                </Link>
              ) : (
                ticket.customerName
              )}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">{STRINGS.customers.phone}</dt>
            <dd>
              {ticket.customerPhone ? (
                <a href={`tel:${ticket.customerPhone}`} className="underline">
                  {ticket.customerPhone}
                </a>
              ) : (
                STRINGS.common.none
              )}
            </dd>
          </div>
          <Detail label={STRINGS.customers.emailLabel} value={ticket.customerEmail} />
          <Detail
            label={STRINGS.customers.language}
            value={ticket.customerLanguage ? STRINGS.language[ticket.customerLanguage] : null}
          />
        </dl>
      </Section>

      <Section title={STRINGS.tickets.details}>
        <dl className="grid gap-3 sm:grid-cols-2">
          <Detail label={STRINGS.tickets.serviceType} value={ticket.serviceTypeName} />
          <Detail label={STRINGS.tickets.itemTypeLabel} value={ticket.itemType} />
          <Detail label={STRINGS.tickets.brand} value={ticket.itemBrand} />
          <Detail label={STRINGS.tickets.model} value={ticket.itemModel} />
          <Detail label={ticket.itemIdentifierLabel} value={ticket.itemIdentifier} />
          <Detail
            label={STRINGS.tickets.technician}
            value={ticket.technicianName ?? STRINGS.tickets.unassigned}
          />
          <Detail label={STRINGS.tickets.created} value={when(ticket.createdAt)} />
          <Detail
            label={STRINGS.tickets.expected}
            value={ticket.expectedDate ? formatDate(ticket.expectedDate) : null}
          />
          <Detail label={STRINGS.tickets.problem} value={ticket.problemDescription} />
          <Detail label={STRINGS.tickets.condition} value={ticket.itemConditionNotes} />
        </dl>
      </Section>

      <Section title={STRINGS.photos.title}>
        {photos.length === 0 ? (
          <p className="text-muted-foreground">{STRINGS.photos.empty}</p>
        ) : (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {photos.map((photo, index) => (
              <li key={photo.id}>
                <a href={photo.url} target="_blank" rel="noreferrer">
                  <Image
                    src={photo.url}
                    alt={fmt(STRINGS.photos.alt, { n: index + 1 })}
                    width={300}
                    height={300}
                    unoptimized
                    className="aspect-square w-full rounded-lg border object-cover"
                  />
                </a>
              </li>
            ))}
          </ul>
        )}
        {business.featureFlags.photoUpload && can(actor, 'photo.upload', resource) ? (
          <div className="mt-3">
            <PhotoUploader ticketId={id} maxLongEdge={business.settings.photo.maxLongEdgePx} />
          </div>
        ) : null}
      </Section>

      <Section title={STRINGS.notes.title}>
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
      </Section>

      <Section title={STRINGS.timeline.title}>
        <ol className="flex flex-col gap-2 border-l pl-4">
          {timeline.map((entry) => (
            <li key={`${entry.type}-${entry.id}`} className="text-sm">
              <span className="font-medium">{STRINGS.timeline[entry.type]}</span>{' '}
              {entry.actorName ? fmt(STRINGS.timeline.by, { name: entry.actorName }) : null}
              <span className="block text-muted-foreground">{when(entry.at)}</span>
            </li>
          ))}
        </ol>
      </Section>
    </>
  );
}
