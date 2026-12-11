/**
 * Small server-drawn charts for reports (M22). Thin marks, one axis, a hover title on every mark, a legend
 * when there are two series, and the numbers as a table for anyone who cannot use the picture.
 */

import { fmt, STRINGS } from '@/shared/strings/en';

export interface Series {
  label: string;
  /** CSS colour, e.g. `var(--series-1)`. */
  color: string;
  values: number[];
}

/** Horizontal bars, one series, value written at the end of each bar. */
export function BarList({ rows, label }: { rows: { label: string; value: number }[]; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul aria-label={label} className="flex flex-col gap-2 text-sm">
      {rows.map((row) => (
        <li key={row.label} className="grid grid-cols-[minmax(6rem,10rem)_1fr_auto] items-center gap-3">
          <span className="truncate text-muted-foreground">{row.label}</span>
          <span
            className="h-3 rounded-r-[4px] bg-[var(--series-1)]"
            style={{ width: `${(row.value / max) * 100}%` }}
            title={fmt(STRINGS.charts.barTip, { label: row.label, value: row.value })}
          />
          <span className="tabular-nums">{row.value}</span>
        </li>
      ))}
    </ul>
  );
}

/** Vertical columns per period: one series, or two side by side with a legend. */
export function ColumnChart({
  periods,
  series,
  label,
  format = String,
  tableLabels,
}: {
  periods: string[];
  series: Series[];
  label: string;
  format?: (value: number) => string;
  tableLabels: { period: string; show: string };
}) {
  const width = 440;
  const height = 176;
  const top = 24;
  const bottom = 22;
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const slot = width / Math.max(1, periods.length);
  const gap = 2;
  const barWidth = Math.max(2, (slot * 0.7 - gap * (series.length - 1)) / series.length);
  const y = (value: number) => top + (height - top - bottom) * (1 - value / max);
  const base = height - bottom;
  const tick = (i: number) =>
    i === 0 || i === periods.length - 1 || i === Math.floor((periods.length - 1) / 2);

  return (
    <figure className="flex flex-col gap-3">
      {series.length > 1 ? (
        <ul className="flex flex-wrap gap-4 text-sm" aria-hidden>
          {series.map((s) => (
            <li key={s.label} className="flex items-center gap-2">
              <span className="size-3 rounded-sm" style={{ background: s.color }} />
              {s.label}
            </li>
          ))}
        </ul>
      ) : null}
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="h-auto w-full">
        {/* Gridlines at the top value and at half of it, each with its value above the line. */}
        {[max, max / 2].map((value) => (
          <g key={value}>
            <line
              x1={0}
              x2={width}
              y1={y(value)}
              y2={y(value)}
              className="stroke-border"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <text x={0} y={y(value) - 5} className="fill-muted-foreground text-[11px]">
              {format(Number.isInteger(value) ? value : Math.round(value))}
            </text>
          </g>
        ))}
        <line x1={0} x2={width} y1={base} y2={base} className="stroke-border" strokeWidth={1} />
        {periods.map((period, i) => (
          <g key={period}>
            {series.map((s, j) => {
              const value = s.values[i] ?? 0;
              const x =
                i * slot +
                (slot - (barWidth * series.length + gap * (series.length - 1))) / 2 +
                j * (barWidth + gap);
              const h = Math.max(value > 0 ? 1 : 0, base - y(value));
              return (
                <g key={s.label}>
                  <title>{fmt(STRINGS.charts.tip, { period, series: s.label, value: format(value) })}</title>
                  {/* A taller invisible target makes small bars easy to hover. */}
                  <rect x={x} y={top} width={barWidth} height={base - top} fill="transparent" />
                  <rect
                    x={x}
                    y={base - h}
                    width={barWidth}
                    height={h}
                    rx={Math.min(4, barWidth / 2)}
                    fill={s.color}
                  />
                </g>
              );
            })}
            {tick(i) ? (
              <text
                x={i * slot + slot / 2}
                y={height - 6}
                textAnchor="middle"
                className="fill-muted-foreground text-[11px]"
              >
                {period}
              </text>
            ) : null}
          </g>
        ))}
      </svg>
      <details className="text-sm">
        <summary className="min-h-11 cursor-pointer py-2 text-muted-foreground">{tableLabels.show}</summary>
        <table className="w-full text-left">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1 pr-3 font-medium">{tableLabels.period}</th>
              {series.map((s) => (
                <th key={s.label} className="py-1 pr-3 text-right font-medium">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {periods.map((period, i) => (
              <tr key={period} className="border-t">
                <td className="py-1 pr-3">{period}</td>
                {series.map((s) => (
                  <td key={s.label} className="py-1 pr-3 text-right tabular-nums">
                    {format(s.values[i] ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
