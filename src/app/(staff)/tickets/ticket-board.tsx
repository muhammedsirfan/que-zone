'use client';

import { AlertTriangle, PauseCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { NativeSelect } from '@/components/app/form';
import { TicketTag } from '@/components/app/ticket-tag';
import { useFill, useStrings } from '@/components/app/vocabulary';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/shared/domain/dates';
import { fmt } from '@/shared/strings/en';
import { boardMoveAction } from './board-actions';

export interface BoardTicket {
  id: string;
  ticketNumber: string;
  stageKey: string;
  title: string;
  customerName: string | null;
  technicianName: string | null;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  onHold: boolean;
  awaitingParts: boolean;
  expectedDate: string | null;
  overdue: boolean;
}

/**
 * One column per step. A card can be dragged to another column, or moved with the select on the card
 * (for touch screens and the keyboard). Either way the workflow engine decides whether the move is allowed.
 */
export function TicketBoard({
  steps,
  tickets,
}: {
  steps: { key: string; name: string }[];
  tickets: BoardTicket[];
}) {
  const STRINGS = useStrings();
  const fill = useFill();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [over, setOver] = useState<string>();
  const [note, setNote] = useState<string>();

  function move(ticket: BoardTicket, to: string) {
    setOver(undefined);
    if (to === ticket.stageKey) return;
    start(async () => {
      const result = await boardMoveAction({ ticketId: ticket.id, from: ticket.stageKey, to });
      if (result.moved) {
        setNote(undefined);
        router.refresh();
      } else {
        setNote(fmt(STRINGS.tickets.moveOpened, { ticket: ticket.ticketNumber }));
        router.push(`/tickets/${ticket.id}`);
      }
    });
  }

  return (
    <div>
      <p role="status" aria-live="polite" className="min-h-6 text-sm text-muted-foreground">
        {note ? fill(note) : null}
      </p>
      <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0" aria-busy={busy}>
        {steps.map((step) => {
          const cards = tickets.filter((t) => t.stageKey === step.key);
          return (
            <section
              key={step.key}
              aria-label={step.name}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(step.key);
              }}
              onDragLeave={() => setOver((now) => (now === step.key ? undefined : now))}
              onDrop={(e) => {
                e.preventDefault();
                const found = tickets.find((t) => t.id === e.dataTransfer.getData('text/plain'));
                if (found) move(found, step.key);
              }}
              className={`flex w-72 shrink-0 snap-start flex-col rounded-xl border bg-muted/40 ${
                over === step.key ? 'ring-2 ring-primary' : ''
              }`}
            >
              <h2 className="flex items-center justify-between px-3 py-2.5 text-sm font-semibold">
                {step.name}
                <span className="rounded-full bg-card px-2 py-0.5 text-xs tabular-nums">{cards.length}</span>
              </h2>
              <ul className="flex min-h-24 flex-col gap-2 p-2 pt-0">
                {cards.length === 0 ? (
                  <li className="p-3 text-center text-sm text-muted-foreground">
                    {STRINGS.tickets.boardEmpty}
                  </li>
                ) : null}
                {cards.map((ticket) => (
                  <li
                    key={ticket.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', ticket.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    className="cursor-grab rounded-lg border bg-card p-3 shadow-sm active:cursor-grabbing"
                  >
                    <Link
                      href={`/tickets/${ticket.id}`}
                      draggable={false}
                      className="flex flex-col gap-1.5 focus-visible:outline-2"
                    >
                      <span className="flex flex-wrap items-center gap-1.5">
                        <TicketTag number={ticket.ticketNumber} />
                        {ticket.overdue ? (
                          <Badge variant="outline" className="border-destructive/40 text-destructive">
                            <AlertTriangle aria-hidden />
                            {STRINGS.tickets.overdue}
                          </Badge>
                        ) : null}
                        {ticket.onHold ? (
                          <Badge variant="outline" className="text-warning">
                            <PauseCircle aria-hidden />
                            {ticket.awaitingParts ? STRINGS.tickets.awaitingParts : STRINGS.search.onHold}
                          </Badge>
                        ) : null}
                        {ticket.priority === 'urgent' || ticket.priority === 'high' ? (
                          <Badge
                            variant="outline"
                            className={ticket.priority === 'urgent' ? 'text-destructive' : 'text-warning'}
                          >
                            {STRINGS.priority[ticket.priority]}
                          </Badge>
                        ) : null}
                      </span>
                      <span className="line-clamp-2 font-medium break-words">{ticket.title}</span>
                      <span className="truncate text-sm text-muted-foreground">{ticket.customerName}</span>
                      <span className="flex justify-between gap-2 text-xs text-muted-foreground">
                        <span className="truncate">
                          {ticket.technicianName ?? STRINGS.tickets.unassigned}
                        </span>
                        {ticket.expectedDate ? (
                          <span className={ticket.overdue ? 'font-medium text-destructive' : undefined}>
                            {fmt(STRINGS.tickets.due, { date: formatDate(ticket.expectedDate) })}
                          </span>
                        ) : null}
                      </span>
                    </Link>
                    <NativeSelect
                      aria-label={fmt(fill(STRINGS.tickets.moveTo), { ticket: ticket.ticketNumber })}
                      value=""
                      disabled={busy}
                      onChange={(e) => move(ticket, e.target.value)}
                      className="mt-2 h-11 text-sm"
                    >
                      <option value="">{STRINGS.tickets.moveChoose}</option>
                      {steps
                        .filter((s) => s.key !== ticket.stageKey)
                        .map((s) => (
                          <option key={s.key} value={s.key}>
                            {s.name}
                          </option>
                        ))}
                    </NativeSelect>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
