import { startCall } from '@/server/services/voice';
import { jsonBody, respondAgent } from '../respond-agent';

export async function POST(request: Request) {
  return respondAgent(request, async (caller) => startCall(caller, await jsonBody(request)));
}
