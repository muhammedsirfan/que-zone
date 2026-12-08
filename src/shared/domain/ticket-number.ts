/** PLAN Q5: prefix plus a six digit sequence that keeps growing past six digits. */
export function formatTicketNumber(prefix: string, seq: number): string {
  return `${prefix}-${String(seq).padStart(6, '0')}`;
}
