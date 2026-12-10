import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { tryGetActorContext } from '@/server/auth/actor';
import { ConflictError, ForbiddenError, NotFoundError } from '@/server/lib/errors';
import { renderLabelPdf } from '@/server/services/labels';

/** The ticket's labels as a PDF at the exact label size, one page per item (spec §9 Labels). */
export async function GET(request: NextRequest, context: RouteContext<'/tickets/[id]/label/pdf'>) {
  const actor = await tryGetActorContext();
  if (!actor) return NextResponse.redirect(new URL('/login', request.url));
  const { id } = await context.params;
  const notFound = () => new Response(null, { status: 404 });
  if (!z.uuid().safeParse(id).success) return notFound();

  try {
    // The print page's choices: design, size, items and copies (spec §17 item 6).
    const params = request.nextUrl.searchParams;
    const options = Object.fromEntries(
      ['presetId', 'size', 'widthMm', 'heightMm', 'items', 'copies'].flatMap((key) =>
        params.get(key) ? [[key, params.get(key)]] : [],
      ),
    );
    const { bytes, fileName } = await renderLabelPdf(actor, id, options);
    return new Response(bytes as Uint8Array<ArrayBuffer>, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${fileName.replace(/[^\w.-]/g, '_')}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) return notFound();
    // A switched-off tag: the label page explains it.
    if (error instanceof ConflictError)
      return NextResponse.redirect(new URL(`/tickets/${id}/label`, request.url));
    throw error;
  }
}
