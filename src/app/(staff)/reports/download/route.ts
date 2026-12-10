import { NextResponse, type NextRequest } from 'next/server';
import { tryGetActorContext } from '@/server/auth/actor';
import { ForbiddenError } from '@/server/lib/errors';
import { getReportForExport, reportCsv, reportPdf } from '@/server/services/reports';

/** The report as CSV or PDF (spec §8 Reports, Q122). `?format=csv|pdf&from=…&to=…`. */
export async function GET(request: NextRequest) {
  const actor = await tryGetActorContext();
  if (!actor) return NextResponse.redirect(new URL('/login', request.url));
  const params = request.nextUrl.searchParams;
  const format = params.get('format') === 'pdf' ? 'pdf' : 'csv';
  try {
    const report = await getReportForExport(actor, {
      from: params.get('from') ?? undefined,
      to: params.get('to') ?? undefined,
    });
    const name = `report-${report.range.from}-to-${report.range.to}.${format}`;
    const headers = {
      'Content-Disposition': `attachment; filename="${name}"`,
      'Cache-Control': 'private, no-store',
    };
    if (format === 'pdf') {
      const bytes = await reportPdf(report);
      return new Response(bytes as Uint8Array<ArrayBuffer>, {
        headers: { ...headers, 'Content-Type': 'application/pdf' },
      });
    }
    // A byte order mark so spreadsheet programs read the file as UTF-8.
    return new Response(`\uFEFF${reportCsv(report)}`, {
      headers: { ...headers, 'Content-Type': 'text/csv; charset=utf-8' },
    });
  } catch (error) {
    if (error instanceof ForbiddenError) return new Response(null, { status: 403 });
    throw error;
  }
}
