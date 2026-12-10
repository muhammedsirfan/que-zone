import { toActionResult } from '@/server/lib/action-result';
import { endWebCall } from '@/server/services/assistant';

/**
 * The browser ends a web call (M32). A route, not a server action, so a closing page can still send it with
 * `navigator.sendBeacon`. The length comes from the server's clock; the body only names the call.
 */
export async function POST(request: Request, { params }: RouteContext<'/t/[token]/call/end'>) {
  const { token } = await params;
  let body: { callId?: unknown; usage?: unknown } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }
  const result = await toActionResult(() => endWebCall(token, String(body.callId ?? ''), body.usage ?? null));
  return Response.json(result.ok ? { ok: true } : { ok: false, error: result.error.code }, {
    status: result.ok ? 200 : result.error.code === 'QZ_NOT_FOUND' ? 404 : 409,
  });
}
