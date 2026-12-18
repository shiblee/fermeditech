"use client";
// Manufacturer area → unit: the complete journey of one unit (received, assigned, returned, condition changes),
// its assignments with city and dates. No personal data and no internal Fermeditech notes.
import { use, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, SkeletonRows } from "@/components/admin/ui";
import { SortTh, sortRows, useSort } from "@/components/admin/sort";
import { PURPOSE_LABEL } from "@/components/admin/catalogue-constants";
import { ConditionBadge, fmtDay, Timeline, type UnitEvent } from "@/components/units/UnitViews";
import { ManufacturerShell } from "@/components/manufacturer/ManufacturerShell";

interface Assignment { reference: string; city: string; assignedAt: string; expectedReturnAt: string | null; returnedAt: string | null; returnCondition: string | null; days: number; overdue: boolean }
interface Data {
  unit: { id: string; serialNumber: string; condition: string; purpose: string; since: string };
  product: { id: string; name: string; modelNumber: string };
  stats: { assignments: number; daysAssigned: number; returns: number };
  current: Assignment | null;
  assignments: Assignment[];
  events: UnitEvent[];
}

function UnitHistory({ id }: { id: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const s = useSort();
  useEffect(() => { api<Data>(`/manufacturer/units/${id}`).then(setD).catch((e) => setError(errorText(e))); }, [id]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!d) return <SkeletonRows rows={8} />;
  const cur = d.current;

  return (
    <>
      <nav className="small muted" aria-label="Breadcrumb" style={{ marginBottom: 8 }}><a href="/manufacturer">Products</a> › <a href={`/manufacturer/products/${d.product.id}`}>{d.product.name}</a> › {d.unit.serialNumber}</nav>
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}><span className="mono">{d.unit.serialNumber}</span> <ConditionBadge condition={d.unit.condition} /></h1>
          <p>{d.product.name}{d.product.modelNumber ? ` (${d.product.modelNumber})` : ""} · {PURPOSE_LABEL[d.unit.purpose] ?? d.unit.purpose} · in stock since {fmtDay(d.unit.since)}</p>
        </div>
      </div>
      {cur ? (
        <Alert tone={cur.overdue ? "warning" : "info"}>
          Assigned{cur.city ? <> in <strong>{cur.city}</strong></> : null} {Date.parse(cur.assignedAt) > Date.now() ? <>from {fmtDay(cur.assignedAt)} (not started yet)</> : <>since {fmtDay(cur.assignedAt)} ({cur.days} day(s))</>} · {cur.expectedReturnAt ? <>expected back {fmtDay(cur.expectedReturnAt)}{cur.overdue ? <strong> (overdue)</strong> : null}</> : "no return date agreed"} · <span className="mono">{cur.reference}</span>
        </Alert>
      ) : null}
      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        {[["Times assigned", d.stats.assignments], ["Days assigned in total", d.stats.daysAssigned], ["Returns", d.stats.returns]].map(([l, v]) => (
          <div key={l} className="card kpi"><span className="value">{v}</span><span className="label">{l}</span></div>
        ))}
      </div>
      <div className="split-2">
        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Assignments</h2>
          {!d.assignments.length ? <p className="muted">Never assigned.</p> : (
            <div className="table-wrap" role="region" aria-label="Assignments" tabIndex={0}>
              <table className="data">
                <thead><tr><SortTh s={s} k="ref">Assignment</SortTh><SortTh s={s} k="location">Location</SortTh><SortTh s={s} k="from">From</SortTh><SortTh s={s} k="expected">Expected back</SortTh><SortTh s={s} k="returned">Returned</SortTh><SortTh s={s} k="days">Days</SortTh><SortTh s={s} k="condition">Condition on return</SortTh></tr></thead>
                <tbody>
                  {sortRows(d.assignments, s.sort, { ref: (a) => a.reference, location: (a) => a.city, from: (a) => a.assignedAt, expected: (a) => a.expectedReturnAt, returned: (a) => a.returnedAt, days: (a) => a.days, condition: (a) => a.returnCondition }).map((a) => (
                    <tr key={a.reference}>
                      <td className="mono">{a.reference}</td>
                      <td>{a.city || "—"}</td>
                      <td className="small">{fmtDay(a.assignedAt)}</td>
                      <td className="small">{fmtDay(a.expectedReturnAt)}{a.overdue ? <> <span className="badge badge-danger">overdue</span></> : null}</td>
                      <td className="small">{a.returnedAt ? fmtDay(a.returnedAt) : <span className="badge badge-info">still out</span>}</td>
                      <td>{a.days}</td>
                      <td>{a.returnCondition ? <ConditionBadge condition={a.returnCondition} /> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Timeline</h2>
          <Timeline events={d.events} />
        </section>
      </div>
    </>
  );
}

export default function ManufacturerUnit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <ManufacturerShell>{() => <UnitHistory id={id} />}</ManufacturerShell>;
}
