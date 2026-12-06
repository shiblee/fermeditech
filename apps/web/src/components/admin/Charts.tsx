"use client";
// Small, dependency-free chart for the dashboard (Monthly progress). Specs: columns <= 24px with 4px rounded data-ends
// on a single baseline, 2px gaps, hairline recessive grid, hover + keyboard tooltip with a hit area larger than the
// marks, a legend, and a table view of the same data.
import { useId, useState } from "react";

const nf = new Intl.NumberFormat("en-GB");
const compact = (n: number) => (n >= 10_000 ? new Intl.NumberFormat("en-GB", { notation: "compact" }).format(n) : nf.format(n));
function niceMax(max: number) {
  if (max <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * pow >= max) return m * pow;
  return 10 * pow;
}

export interface Series { key: string; label: string; colorVar: string }

/**
 * Grouped columns: one group per period, one column per series (fixed colour order, never cycled). Legend above the
 * plot, a tooltip with every series for the hovered or focused period, and a table view of the same numbers.
 */
export function GroupedColumnChart({ title, series, data, height = 260 }: {
  title: string; series: Series[]; data: { label: string; short: string; values: Record<string, number> }[]; height?: number;
}) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const W = 760, padL = 44, padB = 24, padT = 10;
  const all = data.flatMap((d) => series.map((s) => d.values[s.key] ?? 0));
  const max = niceMax(Math.max(0, ...all));
  const plotH = height - padB - padT;
  const slot = (W - padL) / Math.max(1, data.length);
  const groupW = Math.min(series.length * 24 + (series.length - 1) * 2, slot * 0.72);
  const bw = Math.max(3, (groupW - (series.length - 1) * 2) / series.length); // 2px surface gap between bars
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];
  const base = padT + plotH;
  const bar = (x: number, v: number) => {
    const top = y(v), h = base - top, r = Math.min(4, bw / 2, h);
    return h > 0 ? `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${base} Z` : "";
  };
  return (
    <figure className="chart" aria-labelledby={`${id}-t`}>
      <div className="chart-head">
        <figcaption id={`${id}-t`}>{title}</figcaption>
        <button type="button" className="btn btn-ghost btn-sm" aria-pressed={table} onClick={() => setTable(!table)}>{table ? "Chart" : "Table"}</button>
      </div>
      <ul className="chart-legend" aria-label="Legend">
        {series.map((s) => <li key={s.key}><span className="chart-swatch" style={{ background: `var(${s.colorVar})` }} aria-hidden="true" />{s.label}</li>)}
      </ul>
      {table ? (
        <div className="table-wrap" tabIndex={0} role="region" aria-labelledby={`${id}-t`}>
          <table className="data"><thead><tr><th>Month</th>{series.map((s) => <th key={s.key} style={{ textAlign: "right" }}>{s.label}</th>)}</tr></thead>
            <tbody>{data.map((d) => <tr key={d.label}><td>{d.label}</td>{series.map((s) => <td key={s.key} style={{ textAlign: "right" }}>{nf.format(d.values[s.key] ?? 0)}</td>)}</tr>)}</tbody></table>
        </div>
      ) : (
        <div className="chart-plot" onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${height}`} role="group" aria-label={`${title}. ${data.length} months, ${series.length} services.`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="chart-grid" />
                <text x={padL - 8} y={y(t)} className="chart-axis" textAnchor="end" dominantBaseline="middle">{compact(t)}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const gx = padL + i * slot + (slot - groupW) / 2;
              const label = `${d.label}: ${series.map((s) => `${s.label} ${nf.format(d.values[s.key] ?? 0)}`).join(", ")}`;
              return (
                <g key={d.label} className={hover !== null && hover !== i ? "chart-dim" : undefined}>
                  {hover === i ? <rect x={padL + i * slot + 2} y={padT} width={slot - 4} height={plotH} className="chart-hover-band" /> : null}
                  {series.map((s, k) => {
                    const p = bar(gx + k * (bw + 2), d.values[s.key] ?? 0);
                    return p ? <path key={s.key} d={p} style={{ fill: `var(${s.colorVar})` }} /> : null;
                  })}
                  <rect x={padL + i * slot} y={padT} width={slot} height={plotH} fill="transparent" tabIndex={0} role="img" aria-label={label}
                    onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} />
                  <text x={padL + i * slot + slot / 2} y={height - 6} className="chart-axis" textAnchor="middle">{d.short}</text>
                </g>
              );
            })}
            <line x1={padL} x2={W} y1={base} y2={base} className="chart-baseline" />
          </svg>
          {hover !== null && data[hover] ? (
            <div className="chart-tip" role="status" style={{
              // Beside the month, inside the plot: to the left of right-hand months, to the right of the others.
              left: `${((padL + hover * slot + (hover >= data.length / 2 ? 0 : slot)) / W) * 100}%`, top: `${(padT / height) * 100}%`,
              transform: hover >= data.length / 2 ? "translateX(calc(-100% - 8px))" : "translateX(8px)",
            }}>
              <div className="muted" style={{ marginBottom: 4 }}>{data[hover].label}</div>
              {series.map((s) => (
                <div key={s.key} className="chart-tip-row"><span className="chart-swatch" style={{ background: `var(${s.colorVar})` }} aria-hidden="true" />{s.label}<strong>{nf.format(data[hover]!.values[s.key] ?? 0)}</strong></div>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </figure>
  );
}
