import { addNote } from '@/server/services/voice';
import { jsonBody, respondAgent } from '../../../respond-agent';

export async function POST(
  request: Request,
  { params }: RouteContext<'/api/v1/agent/tickets/[number]/notes'>,
) {
  const { number } = await params;
  return respondAgent(request, async (caller) => {
    await addNote(caller, number, await jsonBody(request));
    return { added: true };
  });
}
