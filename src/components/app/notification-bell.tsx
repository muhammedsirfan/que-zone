'use client';

import { Bell, CheckCircle2, MessageSquare, PhoneCall, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState, useTransition } from 'react';
import { cn } from 'cn';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { TicketTag } from '@/components/app/ticket-tag';
import { useStrings } from '@/components/app/vocabulary';
import { fmt } from '@/shared/strings/en';

export type BellAlertKind = 'estimate_approved' | 'estimate_rejected' | 'callback' | 'message';

export interface BellAlert {
  id: string;
  kind: BellAlertKind;
  ticketId: string;
  ticketNumber: string;
  customerName: string;
  createdAt: Date;
  isNew: boolean;
}

type Result<T> = { ok: true; data: T } | { ok: false };

const ICONS = {
  estimate_approved: { icon: CheckCircle2, tone: 'bg-success-surface text-success' },
  estimate_rejected: { icon: XCircle, tone: 'bg-danger-surface text-destructive' },
  callback: { icon: PhoneCall, tone: 'bg-info-surface text-info' },
  message: { icon: MessageSquare, tone: 'bg-primary/10 text-primary' },
} as const;

const POLL_MS = 60_000;

/** "5 min ago", "2 h ago", "3 days ago": enough to tell new from old without a time zone. */
function ago(date: Date, now: number): string {
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto', style: 'short' });
  const minutes = Math.round((new Date(date).getTime() - now) / 60_000);
  if (Math.abs(minutes) < 60) return rtf.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return rtf.format(hours, 'hour');
  return rtf.format(Math.round(hours / 24), 'day');
}

/**
 * The staff bell (Q160): what customers did lately (an estimate approved or declined, a call-back request, a
 * message). The badge counts what arrived since the bell was last opened; opening it marks all as seen.
 */
export function NotificationBell({
  initialUnread,
  open: openBell,
  poll,
  showRequests,
}: {
  initialUnread: number;
  /** The person may handle call-back requests and messages: link to that list. */
  showRequests: boolean;
  open: () => Promise<Result<{ unread: number; alerts: BellAlert[] }>>;
  poll: () => Promise<Result<number>>;
}) {
  const text = useStrings().alerts;
  const [unread, setUnread] = useState(initialUnread);
  const [alerts, setAlerts] = useState<BellAlert[] | null>(null);
  const [now, setNow] = useState(0);
  const [pending, startTransition] = useTransition();

  const refresh = useCallback(async () => {
    if (document.visibilityState !== 'visible') return;
    const result = await poll();
    if (result.ok) setUnread(result.data);
  }, [poll]);

  useEffect(() => {
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    const onShow = () => void refresh();
    document.addEventListener('visibilitychange', onShow);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [refresh]);

  const onOpenChange = (isOpen: boolean) => {
    if (!isOpen) return;
    startTransition(async () => {
      const result = await openBell();
      setNow(Date.now());
      if (result.ok) {
        setAlerts(result.data.alerts);
        setUnread(0);
      }
    });
  };

  const label = unread > 0 ? fmt(text.labelNew, { n: unread }) : text.label;
  // The ticket number is always a TicketTag, so it never breaks across lines.
  const line = (alert: BellAlert) => {
    const [before, after = ''] = fmt(text.kinds[alert.kind], { customer: alert.customerName }).split(
      '{number}',
    );
    return (
      <>
        {before}
        <TicketTag number={alert.ticketNumber} />
        {after}
      </>
    );
  };

  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        title={label}
        aria-label={label}
        className="relative flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground lg:size-9"
      >
        <Bell aria-hidden className="size-5 lg:size-4" />
        {unread > 0 ? (
          <span
            aria-hidden
            className="absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-semibold text-white lg:top-0 lg:right-0"
          >
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(24rem,calc(100vw-1.5rem))] p-0">
        <p className="border-b px-4 py-3 text-sm font-semibold">{text.title}</p>
        <div className="max-h-[min(28rem,70vh)] overflow-y-auto py-1">
          {alerts === null || (pending && alerts.length === 0) ? (
            <div className="flex flex-col gap-3 p-4" aria-busy>
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : alerts.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">{text.none}</p>
          ) : (
            alerts.map((alert) => {
              const { icon: Icon, tone } = ICONS[alert.kind];
              return (
                <DropdownMenuItem key={alert.id} asChild className="rounded-none px-4 py-3">
                  <Link href={`/tickets/${alert.ticketId}`} className="flex min-h-11 items-start gap-3">
                    <span
                      className={cn(
                        'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg',
                        tone,
                      )}
                    >
                      <Icon aria-hidden className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn('block text-sm leading-7', alert.isNew && 'font-semibold')}>
                        {line(alert)}
                      </span>
                      <span className="block text-xs text-muted-foreground">{ago(alert.createdAt, now)}</span>
                    </span>
                    {alert.isNew ? (
                      <span className="mt-2 size-2 shrink-0 rounded-full bg-primary">
                        <span className="sr-only">{text.new}</span>
                      </span>
                    ) : null}
                  </Link>
                </DropdownMenuItem>
              );
            })
          )}
        </div>
        {showRequests ? (
          <DropdownMenuItem asChild className="rounded-none border-t px-4 py-3">
            <Link href="/callbacks" className="min-h-11 text-sm font-medium text-primary">
              {text.requests}
            </Link>
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
