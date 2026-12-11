import { listStages } from '@/server/services/workflow';
import { respond } from '../respond';

export async function GET() {
  return respond((actor) => listStages(actor));
}
