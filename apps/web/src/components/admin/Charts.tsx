"use client";
// Small, dependency-free charts for the reports page (one series each, so no legend; the title names it).
// Specs: columns <= 24px with 4px rounded data-ends on a single baseline, hairline recessive grid,
// hover + keyboard tooltip per mark with a hit area larger than the mark, and a table view of the same data.
import { useId, useState } from "react";

const nf = new Intl.NumberFormat("en-GB");
const compact = (n: number) => (n >= 10_000 ? new Intl.NumberFormat("en-GB", { notation: "compact" }).format(n) : nf.format(n));
function niceMax(max: number) {
  if (max <= 4) return 4;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * pow >= max) return m * pow;
  return 10 * pow;
}

export function ColumnChart({ title, data, valueLabel, height = 220 }: { title: string; data: { label: string; short: string; value: number }[]; valueLabel: string; height?: number }) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const W = 760, padL = 44, padB = 24, padT = 10;
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const plotH = height - padB - padT;
  const slot = (W - padL) / Math.max(1, data.length);
  const bw = Math.min(24, Math.max(3, slot - 2)); // 2px surface gap between neighbours
  const y = (v: number) => padT + plotH - (v / max) * plotH;
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];
  const labelEvery = Math.ceil(data.length / 8);
  return (
    <figure className="chart" aria-labelledby={`${id}-t`}>
      <div className="chart-head"><figcaption id={`${id}-t`}>{title}</figcaption><button type="button" className="btn btn-ghost btn-sm" aria-pressed={table} onClick={() => setTable(!table)}>{table ? "Chart" : "Table"}</button></div>
      {table ? (
        <div className="table-wrap" style={{ maxHeight: height + 40, overflow: "auto" }} tabIndex={0} role="region" aria-labelledby={`${id}-t`}><table className="data"><thead><tr><th>Date</th><th style={{ textAlign: "right" }}>{valueLabel}</th></tr></thead><tbody>{data.map((d) => <tr key={d.label}><td>{d.label}</td><td style={{ textAlign: "right" }}>{nf.format(d.value)}</td></tr>)}</tbody></table></div>
      ) : (
        <div className="chart-plot" onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${height}`} role="group" aria-label={`${title}. ${data.length} values, highest ${nf.format(Math.max(0, ...data.map((d) => d.value)))}.`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W} y1={y(t)} y2={y(t)} className="chart-grid" />
                <text x={padL - 8} y={y(t)} className="chart-axis" textAnchor="end" dominantBaseline="middle">{compact(t)}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const x = padL + i * slot + (slot - bw) / 2;
              const h = Math.max(0, padT + plotH - y(d.value));
              const r = Math.min(4, bw / 2, h);
              const top = y(d.value);
              const base = padT + plotH;
              // Rounded data-end, square at the baseline.
              const path = h > 0 ? `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${base} Z` : "";
              return (
                <g key={d.label}>
                  {path ? <path d={path} className={`chart-bar${hover === i ? " is-hover" : ""}`} /> : null}
                  <rect x={padL + i * slot} y={padT} width={slot} height={plotH} fill="transparent" tabIndex={0} role="img" aria-label={`${d.label}: ${nf.format(d.value)} ${valueLabel}`}
                    onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} />
                  {i % labelEvery === 0 ? <text x={padL + i * slot + slot / 2} y={height - 6} className="chart-axis" textAnchor="middle">{d.short}</text> : null}
                </g>
              );
            })}
            <line x1={padL} x2={W} y1={padT + plotH} y2={padT + plotH} className="chart-baseline" />
          </svg>
          {hover !== null && data[hover] ? (
            <div className="chart-tip" style={{ left: `${((padL + hover * slot + slot / 2) / W) * 100}%`, top: `${(y(data[hover].value) / height) * 100}%` }} role="status">
              <strong>{nf.format(data[hover].value)}</strong> <span>{valueLabel}</span><div className="muted">{data[hover].label}</div>
            </div>
          ) : null}
        </div>
      )}
    </figure>
  );
}

/** Ranked horizontal bars with the value at the tip (text in text colour, bar carries the data colour). */
export function BarList({ title, rows, empty = "No data yet" }: { title: string; rows: { label: string; value: number; href?: string }[]; empty?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <figure className="chart">
      <div className="chart-head"><figcaption>{title}</figcaption></div>
      {rows.length === 0 ? <p className="muted small">{empty}</p> : (
        <ul className="barlist">
          {rows.map((r) => (
            <li key={r.label}>
              <span className="barlist-label">{r.href ? <a href={r.href} target="_blank" rel="noopener">{r.label}</a> : r.label}</span>
              <span className="barlist-track"><span className="barlist-bar" style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }} /></span>
              <span className="barlist-value">{nf.format(r.value)}</span>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}

/** Stat tile: label · value · optional delta vs the previous period (colour = direction × whether up is good). */
export function StatTile({ label, value, delta, upIsGood = true, hint }: { label: string; value: string; delta?: number | null; upIsGood?: boolean; hint?: string }) {
  const tone = delta === undefined || delta === null || delta === 0 ? "neutral" : (delta > 0) === upIsGood ? "good" : "bad";
  return (
    <div className="card stat-tile">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {delta !== undefined && delta !== null ? <span className={`stat-delta is-${tone}`}>{delta > 0 ? "▲" : delta < 0 ? "▼" : "■"} {delta > 0 ? "+" : ""}{delta}% <span className="muted">vs previous period</span></span> : hint ? <span className="muted small">{hint}</span> : null}
    </div>
  );
}
