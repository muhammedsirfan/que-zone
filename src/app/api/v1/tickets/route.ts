import type { NextRequest } from 'next/server';
import { searchTickets } from '@/server/services/search';
import { respond } from '../respond';

export async function GET(request: NextRequest) {
  const filter = Object.fromEntries(request.nextUrl.searchParams);
  return respond((actor) => searchTickets(actor, filter));
}
