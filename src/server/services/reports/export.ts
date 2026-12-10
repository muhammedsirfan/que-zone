import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { formatDate } from '@/shared/domain/dates';
import { DEFAULT_VOCABULARY, fillDeep } from '@/shared/domain/vocabulary';
import { formatMoney } from '@/shared/domain/money';
import { fmt, STRINGS } from '@/shared/strings/en';
import type { Report } from './reports.service';
import { csvField } from './rules';

/** Files speak the product's default words, like the API. */
const r = () => fillDeep(STRINGS.reports, DEFAULT_VOCABULARY);

/** The report as label/value tables, shared by CSV and PDF (Q122). */
function tables(report: Report): { title: string; rows: [string, string | number][] }[] {
  const t = r();
  const money = (minor: number) => formatMoney(minor, report.currency);
  const { totals } = report;
  const out: { title: string; rows: [string, string | number][] }[] = [
    {
      title: t.sections.totals,
      rows: [
        [t.received, totals.received],
        [t.finished, totals.finished],
        [t.openNow, totals.openNow],
        [t.overdueNow, totals.overdueNow],
        [t.revenue, money(totals.revenueMinor)],
        [t.turnaround, totals.turnaroundMedianDays ?? ''],
        [t.repeat, totals.repeatCustomerPercent === null ? '' : `${totals.repeatCustomerPercent}%`],
      ],
    },
    { title: t.sections.steps, rows: report.byStep.map((s) => [s.name, s.count]) },
    {
      title: t.sections.trend,
      rows: report.trend.points.map((p) => [
        formatDate(p.start),
        `${t.receivedSeries} ${p.received} / ${t.finishedSeries} ${p.finished}`,
      ]),
    },
    {
      title: t.sections.workload,
      rows: report.workload.map((w) => [
        w.name ?? t.unassigned,
        `${t.open} ${w.open} / ${t.receivedSeries} ${w.received} / ${t.finishedSeries} ${w.finished}`,
      ]),
    },
  ];
  if (report.voice) {
    out.push({
      title: t.sections.voice,
      rows: [
        [t.calls, report.voice.calls],
        [t.minutes, report.voice.minutes],
        [t.voiceCost, money(report.voice.costMinor)],
        [t.balance, money(report.voice.balanceMinor)],
      ],
    });
  }
  return out;
}

export function reportCsv(report: Report): string {
  const t = r();
  const lines = [t.csvHeader];
  for (const table of tables(report)) {
    for (const [label, value] of table.rows) {
      lines.push([table.title, label, value].map((v) => csvField(v)).join(','));
    }
  }
  // One row per period with both counts, easy to chart in a spreadsheet.
  lines.push('', [t.period, t.receivedSeries, t.finishedSeries].map((v) => csvField(v)).join(','));
  for (const p of report.trend.points) lines.push([p.start, p.received, p.finished].join(','));
  return `${lines.join('\r\n')}\r\n`;
}

/** The built-in font draws Latin text only; anything else becomes `?` (Q78). */
function drawable(font: PDFFont, text: string): string {
  let out = '';
  for (const char of String(text)) {
    try {
      font.widthOfTextAtSize(char, 1);
      out += char;
    } catch {
      out += '?';
    }
  }
  return out;
}

export async function reportPdf(report: Report): Promise<Uint8Array> {
  const t = r();
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const A4: [number, number] = [595.28, 841.89];
  const margin = 50;
  let page: PDFPage = doc.addPage(A4);
  let y = A4[1] - margin;
  const ink = rgb(0.1, 0.1, 0.1);
  const grey = rgb(0.4, 0.4, 0.4);
  const line = (text: string, font: PDFFont, size: number, x = margin, color = ink) => {
    page.drawText(drawable(font, text), { x, y, size, font, color });
  };
  const advance = (by: number) => {
    y -= by;
    if (y < margin) {
      page = doc.addPage(A4);
      y = A4[1] - margin;
    }
  };

  line(`${report.businessName}: ${t.title}`, bold, 18);
  advance(22);
  line(
    fmt(t.rangeLine, { from: formatDate(report.range.from), to: formatDate(report.range.to) }),
    regular,
    11,
    margin,
    grey,
  );
  advance(28);
  for (const table of tables(report)) {
    if (table.rows.length === 0) continue;
    line(table.title, bold, 13);
    advance(18);
    for (const [label, value] of table.rows) {
      line(label, regular, 10);
      line(String(value), regular, 10, 300);
      advance(15);
    }
    advance(12);
  }
  return doc.save();
}
