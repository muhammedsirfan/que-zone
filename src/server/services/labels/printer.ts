import { buildLabelPdf, type PdfLabelSheet } from './pdf';

/** Labels to print: one entry per item, `copies` of each. */
export type LabelJob = PdfLabelSheet & { fileName: string };

export type PrintResult = { kind: 'pdf'; fileName: string; bytes: Uint8Array };

/**
 * Sends labels to a printer (spec §6.8). Only the browser PDF exists: the browser opens the PDF and the
 * person prints it. A Zebra (ZPL) or receipt printer adapter implements the same interface later.
 */
export interface PrinterAdapter {
  key: string;
  print(job: LabelJob): Promise<PrintResult>;
}

export const BrowserPdfAdapter: PrinterAdapter = {
  key: 'browser-pdf',
  async print(job) {
    return { kind: 'pdf', fileName: job.fileName, bytes: await buildLabelPdf(job) };
  },
};
