import { resolveScan } from '@/server/services/qr';
import { respond } from '../../respond';

export async function GET(_request: Request, { params }: RouteContext<'/api/v1/scan/[token]'>) {
  const { token } = await params;
  return respond((actor) => resolveScan(actor, token));
}
