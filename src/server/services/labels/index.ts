export {
  getDesignerSample,
  getLabelData,
  listPresets,
  renderLabelPdf,
  setDefaultPreset,
  setServiceTypePreset,
  upsertPreset,
  type TicketLabels,
} from './labels.service';
export { BrowserPdfAdapter, type LabelJob, type PrinterAdapter, type PrintResult } from './printer';
export type { LabelData, LabelPreset } from './types';
