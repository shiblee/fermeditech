"use client";
// Planning board: rental units × days, with rental bookings and breakdown replacements.
import { Fragment, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, SkeletonRows } from "@/components/admin/ui";

interface Unit { id: string; serialNumber: string; condition: string; product: string; reservations: { id: string; startsAt: string; endsAt: string; sourceType: string; sourceId: string; reference: string; customer: string; status: string | null }[] }
const DAY = 86_400_000;

export default function RentalCalendar() {
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 10));
  const [days, setDays] = useState(28);
  const [data, setData] = useState<{ units: Unit[] } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api(`/admin/rentals/calendar?from=${from}&days=${days}`).then(setData).catch((e) => setError(errorText(e))); }, [from, days]);
  const start = new Date(`${from}T00:00:00Z`).getTime();
  const cols = Array.from({ length: days }, (_, i) => new Date(start + i * DAY));
  const shift = (n: number) => setFrom(new Date(start + n * DAY).toISOString().slice(0, 10));
  const groups = new Map<string, Unit[]>();
  for (const u of data?.units ?? []) groups.set(u.product, [...(groups.get(u.product) ?? []), u]);

  return (
    <>
      <div className="page-header">
        <div><p className="small"><a href="/admin/rentals">← Rentals</a></p><h1>Planning board</h1><p>Every rental unit per day. Blue: rental booking · red: breakdown replacement.</p></div>
        <div className="btn-row">
          <button className="btn btn-secondary btn-sm" onClick={() => shift(-7)}>← Week</button>
          <input type="date" aria-label="Start date" value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} style={{ width: "auto" }} />
          <button className="btn btn-secondary btn-sm" onClick={() => shift(7)}>Week →</button>
          <select aria-label="Days shown" value={days} onChange={(e) => setDays(Number(e.target.value))} style={{ width: "auto" }}><option value={14}>2 weeks</option><option value={28}>4 weeks</option><option value={56}>8 weeks</option></select>
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!data ? <SkeletonRows /> : data.units.length === 0 ? <Alert tone="info">No rental units yet. Add units with purpose “Rental” under Inventory.</Alert> : (
        <div className="table-wrap planner">
          <table className="data" style={{ tableLayout: "fixed", minWidth: 220 + days * 32 }}>
            <thead>
              <tr>
                <th style={{ width: 220 }}>Unit</th>
                {cols.map((d) => <th key={d.toISOString()} style={{ width: 32, padding: "6px 0", textAlign: "center", fontSize: ".6875rem", ...(d.getUTCDay() === 0 || d.getUTCDay() === 6 ? { background: "#f1f5f9", color: "#334155" } : {}) }} title={d.toDateString()}>{d.getUTCDate()}<br />{d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</th>)}
              </tr>
            </thead>
            <tbody>
              {[...groups.entries()].map(([product, units]) => (
                <Fragment key={product}>
                  <tr><th colSpan={days + 1} style={{ background: "#fff", textTransform: "none", letterSpacing: 0, color: "var(--color-navy)", fontSize: ".875rem" }}>{product}</th></tr>
                  {units.map((u) => (
                    <tr key={u.id}>
                      <td className="small"><span className="mono">{u.serialNumber}</span>{u.condition !== "AVAILABLE" && u.condition !== "RENTED" && u.condition !== "RESERVED" ? <> <span className="badge badge-warning">{u.condition.toLowerCase().replace("_", " ")}</span></> : null}</td>
                      <td colSpan={days} style={{ position: "relative", padding: 0, height: 34 }}>
                        {u.reservations.map((r) => {
                          const a = Math.max(0, (new Date(r.startsAt).getTime() - start) / DAY);
                          const b = Math.min(days, (new Date(r.endsAt).getTime() - start) / DAY);
                          if (b <= 0 || a >= days) return null;
                          const href = r.sourceType === "RENTAL" ? `/admin/rentals/${r.sourceId}` : `/admin/service/${r.sourceId}`;
                          return (
                            <a key={r.id} href={href} title={`${r.reference} · ${r.customer}`} className={`planner-bar${r.sourceType === "RENTAL" ? "" : " is-service"}`}
                              style={{ left: `${(a / days) * 100}%`, width: `${((b - a) / days) * 100}%` }}>{r.reference} {r.customer}</a>
                          );
                        })}
                      </td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
