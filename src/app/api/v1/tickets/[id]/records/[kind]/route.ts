import { NotFoundError } from '@/server/lib/errors';
import type { ActorContext } from '@/server/services/permissions';
import {
  createEstimate,
  recordApproval,
  recordHandover,
  recordInspection,
  recordRepair,
  recordTestResult,
} from '@/server/services/records';
import { readBody, respond } from '../../../../respond';

type Write = (actor: ActorContext, raw: unknown) => Promise<{ id: string }>;

/** The same services as the web record forms (`inspectionAction` … `handoverAction`). */
const WRITES: Record<string, Write> = {
  inspection: recordInspection,
  estimate: createEstimate,
  approval: recordApproval,
  repair: recordRepair,
  test: recordTestResult,
  handover: recordHandover,
};

export async function POST(
  request: Request,
  { params }: RouteContext<'/api/v1/tickets/[id]/records/[kind]'>,
) {
  const { id, kind } = await params;
  return respond(async (actor) => {
    const write = Object.hasOwn(WRITES, kind) ? WRITES[kind] : undefined;
    if (!write) throw new NotFoundError();
    return write(actor, { ...(await readBody(request)), ticketId: id });
  });
}
