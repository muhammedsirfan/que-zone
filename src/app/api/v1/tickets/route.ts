import type { NextRequest } from 'next/server';
import { searchTickets } from '@/server/services/search';
import { createTicket } from '@/server/services/tickets';
import { readBody, respond } from '../respond';

/** `mine=1` (the phone's "My jobs") is the technician filter set to the caller. */
export async function GET(request: NextRequest) {
  const { mine, ...filter } = Object.fromEntries(request.nextUrl.searchParams);
  return respond((actor) =>
    searchTickets(actor, mine === '1' && actor.userId ? { ...filter, technician: actor.userId } : filter),
  );
}

export async function POST(request: Request) {
  return respond(async (actor) => createTicket(actor, await readBody(request)));
}
