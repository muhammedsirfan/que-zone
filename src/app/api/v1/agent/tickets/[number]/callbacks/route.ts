import { requestCallback } from '@/server/services/voice';
import { jsonBody, respondAgent } from '../../../respond-agent';

export async function POST(
  request: Request,
  { params }: RouteContext<'/api/v1/agent/tickets/[number]/callbacks'>,
) {
  const { number } = await params;
  return respondAgent(request, async (caller) => requestCallback(caller, number, await jsonBody(request)));
}
