import { endCall } from '@/server/services/voice';
import { jsonBody, respondAgent } from '../../respond-agent';

/** Ends the call. A call under way is charged even if voice was paused meanwhile (Q114). */
export async function PATCH(request: Request, { params }: RouteContext<'/api/v1/agent/calls/[id]'>) {
  const { id } = await params;
  return respondAgent(request, async (caller) => endCall(caller, id, await jsonBody(request)), {
    requireOpen: false,
  });
}
