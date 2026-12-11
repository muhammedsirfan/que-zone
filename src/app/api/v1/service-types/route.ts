import { listServiceTypes } from '@/server/services/tickets';
import { respond } from '../respond';

export async function GET() {
  return respond((actor) => listServiceTypes(actor));
}
