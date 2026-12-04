"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, Pagination, SkeletonRows, Tabs } from "@/components/admin/ui";
import { AskAi, ConditionBadge, FlagBadges, fmtDay, Timeline, type Flag, type UnitEvent } from "@/components/units/UnitViews";

interface Overview {
  counts: { open: number; overdue: number; returned30: number; flaggedUnits: number };
  flagged: { id: string; serialNumber: string; product: string; manufacturer: string; condition: string; flags: Flag[] }[];
  events: UnitEvent[];
  aiEnabled: boolean;
}
interface Row {
  id: string; reference: string; assignedAt: string; expectedReturnAt: string | null; returnedAt: string | null; returnCondition: string | null; overdue: boolean;
  customer: { id: string; name: string; reference: string; city: string };
  unit: { id: string; serialNumber: string; product: string; manufacturer: string };
}

export default function AssignmentsPage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [status, setStatus] = useState("open");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => { api<Overview>("/admin/assignments/overview").then(setOverview).catch((e) => setError(errorText(e))); }, []);
  const load = useCallback(() => {
    const qs = new URLSearchParams({ status, page: String(page) });
    if (q) qs.set("q", q);
    api(`/admin/assignments?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [status, q, page]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);

  const kpis = overview ? [
    { label: "With customers now", value: overview.counts.open, tab: "open" },
    { label: "Overdue returns", value: overview.counts.overdue, tab: "overdue", bad: overview.counts.overdue > 0 },
    { label: "Returned (30 days)", value: overview.counts.returned30, tab: "returned" },
    { label: "Units with warning signs", value: overview.counts.flaggedUnits, bad: overview.counts.flaggedUnits > 0 },
  ] : [];

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Assignments &amp; history</h1>
          <p>Which unit is with which customer, its full history, and warning signs. Every change is e-mailed to the product&apos;s manufacturer (customers are shown to them only as a reference number and city).</p>
        </div>
        <a className="btn btn-primary" href="/admin/inventory?condition=AVAILABLE">Assign a unit</a>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}

      {overview ? (
        <div className="grid grid-4" style={{ marginBottom: 16 }}>
          {kpis.map((k) => (
            <button key={k.label} type="button" className="card kpi" style={{ textAlign: "left", cursor: k.tab ? "pointer" : "default" }} onClick={() => { if (k.tab) { setStatus(k.tab); setPage(1); } }}>
              <span className="value" style={k.bad ? { color: "var(--color-danger)" } : undefined}>{k.value}</span><span className="label">{k.label}</span>
            </button>
          ))}
        </div>
      ) : <SkeletonRows rows={2} />}

      {overview ? <AskAi endpoint="/admin/assignments/ask" enabled={overview.aiEnabled} examples={["Which units are overdue?", "Which units came back damaged this year?", "Which customers have had the most returns?", "Summarise this month's activity"]} /> : null}

      <div className="split-2" style={{ marginTop: 16 }}>
        <div>
          <Tabs label="Assignments" active={status} onChange={(s) => { setStatus(s); setPage(1); }} tabs={[{ id: "open", label: "With customers" }, { id: "overdue", label: "Overdue" }, { id: "returned", label: "Returned" }, { id: "all", label: "All" }]} />
          <div className="toolbar">
            <input type="search" aria-label="Search" placeholder="Serial number, assignment, customer or CUS-reference…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} style={{ minWidth: 320 }} />
          </div>
          {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="truck" title="Nothing here">No assignments match.</Empty></div> : (
            <>
              <div className="table-wrap" role="region" aria-label="Assignments" tabIndex={0}>
                <table className="data">
                  <thead><tr><th>Unit</th><th>Customer</th><th>Since</th><th>Expected back</th><th>Status</th></tr></thead>
                  <tbody>
                    {data.items.map((a) => (
                      <tr key={a.id}>
                        <td><a href={`/admin/assignments/units/${a.unit.id}`} className="mono">{a.unit.serialNumber}</a><div className="small muted">{a.unit.product} · {a.unit.manufacturer}</div></td>
                        <td><a href={`/admin/customers/${a.customer.id}`}>{a.customer.name}</a><div className="small muted">{a.customer.reference} · {a.customer.city || "—"}</div></td>
                        <td className="small">{fmtDay(a.assignedAt)}<div className="muted mono">{a.reference}</div></td>
                        <td className="small">{fmtDay(a.expectedReturnAt)}</td>
                        <td>{a.returnedAt ? <>Returned {fmtDay(a.returnedAt)}{a.returnCondition ? <div><ConditionBadge condition={a.returnCondition} /></div> : null}</> : a.overdue ? <span className="badge badge-danger">Overdue</span> : <span className="badge badge-info">With customer</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
            </>
          )}
        </div>

        <div style={{ display: "grid", gap: 16 }}>
          {overview?.flagged.length ? (
            <section className="card">
              <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Needs attention</h2>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
                {overview.flagged.map((u) => (
                  <li key={u.id}>
                    <a href={`/admin/assignments/units/${u.id}`} className="mono">{u.serialNumber}</a> <ConditionBadge condition={u.condition} />
                    <div className="small muted">{u.product} · {u.manufacturer}</div>
                    <FlagBadges flags={u.flags} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section className="card">
            <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Latest activity</h2>
            {overview ? <Timeline events={overview.events} showUnit={(e) => e.unit ? <a href={`/admin/assignments/units/${e.unit.id}`} className="mono">{e.unit.serialNumber}</a> : null} /> : <SkeletonRows />}
          </section>
        </div>
      </div>
    </>
  );
}
