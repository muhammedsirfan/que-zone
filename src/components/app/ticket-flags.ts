export type FlagTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export type FlagKey = 'overdue' | 'parts' | 'hold' | 'urgent' | 'high' | 'low';
export interface Flag {
  key: FlagKey;
  tone: FlagTone;
}

/**
 * What a ticket row says about a ticket besides its step: the most urgent thing as a chip, the rest as
 * small icons, so a row stays one or two lines tall. Most urgent first.
 */
export function ticketFlags(ticket: {
  overdue: boolean;
  onHold: boolean;
  holdReason: string | null;
  priority: string;
}): { main: Flag | null; rest: Flag[] } {
  const flags: Flag[] = [];
  if (ticket.overdue) flags.push({ key: 'overdue', tone: 'danger' });
  if (ticket.onHold) {
    flags.push(
      ticket.holdReason === 'waiting_parts'
        ? { key: 'parts', tone: 'warning' }
        : { key: 'hold', tone: 'warning' },
    );
  }
  if (ticket.priority === 'urgent') flags.push({ key: 'urgent', tone: 'danger' });
  if (ticket.priority === 'high') flags.push({ key: 'high', tone: 'warning' });
  if (ticket.priority === 'low') flags.push({ key: 'low', tone: 'neutral' });
  return { main: flags[0] ?? null, rest: flags.slice(1) };
}
