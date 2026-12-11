import { listRecords } from '@/server/services/records';
import { getBusiness } from '@/server/services/tenancy';
import { toAppRecords } from '../../../app-shapes';
import { respond } from '../../../respond';

export async function GET(_request: Request, { params }: RouteContext<'/api/v1/tickets/[id]/records'>) {
  const { id } = await params;
  return respond(async (actor) => {
    const [records, business] = await Promise.all([listRecords(actor, id), getBusiness(actor)]);
    return toAppRecords(records, business.settings.tax.rateBp);
  });
}
