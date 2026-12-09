/** Estimate lines with their prices, then subtotal and VAT. Plain markup, so server and client can both use it. */
export function EstimateRows({ rows }: { rows: { label: string; value: string }[] }) {
  if (rows.length === 0) return null;
  return (
    <dl className="my-1 grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 text-sm tabular-nums">
      {rows.map((row, i) => (
        <div key={i} className="contents">
          <dt className="min-w-0 break-words text-muted-foreground">{row.label}</dt>
          <dd className="text-right">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
