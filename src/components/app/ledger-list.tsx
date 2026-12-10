import { formatDateTime } from '@/shared/domain/dates';
import { STRINGS } from '@/shared/strings/en';

/** A wallet's ledger, newest first: what happened, the amount and the balance after it. */
export function LedgerList({
  rows,
  money,
  timeZone,
  heading = true,
}: {
  rows: {
    id: string;
    kind: string;
    amountMinor: number;
    balanceAfterMinor: number;
    note: string | null;
    createdAt: Date;
  }[];
  money: (minor: number) => string;
  timeZone: string;
  /** Off when the panel around the list already says what it is. */
  heading?: boolean;
}) {
  const b = STRINGS.billing;
  return (
    <>
      {heading ? <h3 className="mt-5 mb-2 text-sm font-medium">{b.ledger}</h3> : null}
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{b.noLedger}</p>
      ) : (
        <ul className="flex flex-col divide-y text-sm">
          {rows.map((row) => (
            <li key={row.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-4 py-2.5">
              <span>
                {b.kinds[row.kind as keyof typeof b.kinds] ?? row.kind}
                <span className="block text-xs text-muted-foreground">
                  {[formatDateTime(row.createdAt, timeZone), row.note].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className={`font-medium tabular-nums ${row.amountMinor > 0 ? 'text-success' : ''}`}>
                {money(row.amountMinor)}
              </span>
              <span className="text-muted-foreground tabular-nums">{money(row.balanceAfterMinor)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
