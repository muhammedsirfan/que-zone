import { getConfig } from '@/server/services/voice';
import { respondAgent } from '../respond-agent';

export async function GET(request: Request) {
  return respondAgent(request, (caller) => getConfig(caller));
}
