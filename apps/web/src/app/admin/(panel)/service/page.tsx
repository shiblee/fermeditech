"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Empty, fmtDate, Pagination, SkeletonRows } from "@/components/admin/ui";
import { PRIORITY_TONE, SERVICE_STATUS_LABEL, SERVICE_STATUS_TONE, SERVICE_TYPE_LABEL } from "@/components/admin/service-labels";
import { Icon } from "@/components/Icon";

interface Row { id: string; reference: string; type: string; status: string; priority: string; createdAt: string; respondedAt: string | null; device: string | null; serialNumber: string | null; city: string | null; customer: { id: string; name: string; email: string }; technicians: string[]; nextAppointment: string | null }

const age = (d: string) => {
  const h = Math.floor((Date.now() - new Date(d).getTime()) / 3600_000);
  return h < 1 ? "< 1 h" : h < 48 ? `${h} h` : `${Math.floor(h / 24)} d`;
};

function Inner() {
  const can = useCan();
  const sp = useSearchParams();
  const [f, setF] = useState({ q: "", group: sp.get("group") ?? "", state: "open", priority: "", technician: sp.get("technician") ?? "", type: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number; counts: Record<string, number>; scope: string } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/service-requests?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  // Live queue: refresh every 60 seconds.
  useEffect(() => { const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };

  return (
    <>
      <div className="page-header">
        <div><h1>Service &amp; breakdowns</h1><p>{data?.scope === "assigned" ? "Your assigned jobs." : "All maintenance, repair, installation and inspection requests and 24/7 breakdowns. Urgent first, then oldest."}</p></div>
        {can("service_requests.create") || can("breakdowns.create") ? <a className="btn btn-primary" href="/admin/service/new"><Icon name="plus" />New request</a> : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="btn-row" style={{ marginBottom: 12 }}>
        {[["", "Everything"], ["breakdown", "Breakdowns"], ["service", "Service requests"]].map(([g, label]) => (
          <button key={g || "all"} className={`btn btn-sm ${f.group === g ? "btn-primary" : "btn-secondary"}`} onClick={() => setFilter({ group: g! })}>{label}</button>
        ))}
        <span style={{ width: 16 }} />
        {[["open", "Open"], ["closed", "Finished"], ["all", "All"]].map(([s, label]) => (
          <button key={s} className={`btn btn-sm ${f.state === s ? "btn-primary" : "btn-secondary"}`} onClick={() => setFilter({ state: s! })}>{label}</button>
        ))}
      </div>
      <div className="toolbar">
        <input type="search" aria-label="Search requests" placeholder="Reference, customer, serial, problem…" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
        <select aria-label="Type" value={f.type} onChange={(e) => setFilter({ type: e.target.value })}><option value="">All types</option>{Object.entries(SERVICE_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="Priority" value={f.priority} onChange={(e) => setFilter({ priority: e.target.value })}><option value="">Any priority</option>{["URGENT", "HIGH", "NORMAL", "LOW"].map((p) => <option key={p} value={p}>{p.toLowerCase()}</option>)}</select>
        {data?.scope !== "assigned" ? <select aria-label="Technician" value={f.technician} onChange={(e) => setFilter({ technician: e.target.value })}><option value="">Any technician</option><option value="me">Assigned to me</option><option value="none">Unassigned</option></select> : null}
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="wrench" title="Nothing here">{f.state === "open" ? "No open requests. Well done." : "No requests match these filters."}</Empty></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Reference</th><th>Customer</th><th>Device</th><th>Status</th><th>Technician</th><th>Appointment</th><th>Age</th></tr></thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id} style={r.type === "BREAKDOWN" && !["RESOLVED", "CLOSED", "CANCELLED"].includes(r.status) ? { boxShadow: "inset 3px 0 0 var(--color-danger)" } : undefined}>
                    <td><a href={`/admin/service/${r.id}`} className="mono" style={{ fontWeight: 700 }}>{r.reference}</a><div className="small">{SERVICE_TYPE_LABEL[r.type]}{r.priority !== "NORMAL" ? <> · <span className={`badge badge-${PRIORITY_TONE[r.priority]}`}>{r.priority.toLowerCase()}</span></> : null}</div></td>
                    <td className="small">{r.customer.name}<div className="muted">{r.city ?? r.customer.email}</div></td>
                    <td className="small">{r.device ?? <span className="muted">—</span>}{r.serialNumber ? <div className="mono muted">{r.serialNumber}</div> : null}</td>
                    <td><span className={`badge badge-${SERVICE_STATUS_TONE[r.status] ?? "neutral"}`}>{SERVICE_STATUS_LABEL[r.status] ?? r.status}</span></td>
                    <td className="small">{r.technicians.join(", ") || <span className="muted">Unassigned</span>}</td>
                    <td className="small">{r.nextAppointment ? fmtDate(r.nextAppointment) : <span className="muted">—</span>}</td>
                    <td className="small muted" title={fmtDate(r.createdAt)}>{age(r.createdAt)}{!r.respondedAt && r.status === "SUBMITTED" ? <div style={{ color: "var(--color-danger)", fontWeight: 600 }}>no response</div> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
export default function ServiceQueue() {
  return <Suspense><Inner /></Suspense>;
}
