"use client";
// The queue of service requests, shown either as maintenance and repair or as breakdowns (separate admin sections).
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, fmtDate, Pagination, Select, SkeletonRows } from "@/components/admin/ui";
import { SortTh, useSort } from "@/components/admin/sort";
import { PRIORITY_TONE, SERVICE_STATUS_LABEL, SERVICE_STATUS_TONE, SERVICE_TYPE_LABEL } from "@/components/admin/service-labels";

interface Row { id: string; reference: string; type: string; status: string; priority: string; createdAt: string; respondedAt: string | null; device: string | null; serialNumber: string | null; city: string | null; contact: { name: string; email: string }; }

const GROUPS = {
  service: { title: "Maintenance and repair", types: ["MAINTENANCE", "REPAIR", "INSTALLATION", "INSPECTION"] },
  breakdown: { title: "Breakdowns", types: ["BREAKDOWN"] },
} as const;

function Inner({ group }: { group: keyof typeof GROUPS }) {
  const g = GROUPS[group];
  const sp = useSearchParams();
  const [f, setF] = useState({ q: "", group: group as string, status: "", type: (g.types as readonly string[]).includes(sp.get("type") ?? "") ? sp.get("type")! : "" });
  const [page, setPage] = useState(1);
  const s = useSort(null, () => setPage(1));
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number; counts: Record<string, number>; statuses: string[]; typeCounts: Record<string, number>; scope: string } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page), state: "all" });
    if (s.param) qs.set("sort", s.param);
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/service-requests?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page, s.param]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  // Live queue: refresh every 60 seconds.
  useEffect(() => { const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };

  return (
    <>
      <div className="page-header">
        <div><h1>{g.title}</h1></div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="inquiry-toolbar toolbar-search-first">
        <input type="search" aria-label="Search requests" placeholder="Reference, customer, serial, problem…" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
        {g.types.length > 1 ? (
          <Select aria-label="Filter by type" value={f.type} onChange={(e) => setFilter({ type: e.target.value })}>
            <option value="">All types{data ? ` (${g.types.reduce((a, x) => a + (data.typeCounts[x] ?? 0), 0)})` : ""}</option>
            {g.types.map((t) => <option key={t} value={t}>{SERVICE_TYPE_LABEL[t]}{data ? ` (${data.typeCounts[t] ?? 0})` : ""}</option>)}
          </Select>
        ) : null}
        <Select keepOrder aria-label="Filter by status" value={f.status} onChange={(e) => setFilter({ status: e.target.value })}>
          <option value="">All statuses</option>
          {(data?.statuses ?? []).map((s) => <option key={s} value={s}>{SERVICE_STATUS_LABEL[s] ?? s}{data?.counts[s] ? ` (${data.counts[s]})` : ""}</option>)}
        </Select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="wrench" title="Nothing here">{f.status || f.q || f.type ? "No requests match these filters." : "No requests yet."}</Empty></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><SortTh s={s} k="reference">Reference</SortTh><SortTh s={s} k="customer">Customer</SortTh><SortTh s={s} k="device">Device</SortTh><SortTh s={s} k="status">Status</SortTh><SortTh s={s} k="received">Received</SortTh><th><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id} style={r.type === "BREAKDOWN" && !["RESOLVED", "CLOSED", "CANCELLED"].includes(r.status) ? { boxShadow: "inset 3px 0 0 var(--color-danger)" } : undefined}>
                    <td><span className="mono" style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{r.reference}</span><div className="small">{SERVICE_TYPE_LABEL[r.type]}{r.priority !== "NORMAL" ? <> · <span className={`badge badge-${PRIORITY_TONE[r.priority]}`}>{r.priority.toLowerCase()}</span></> : null}</div></td>
                    <td className="small">{r.contact.name}<div className="muted">{r.city ?? r.contact.email}</div></td>
                    <td className="small">{r.device ?? <span className="muted">—</span>}{r.serialNumber ? <div className="mono muted">{r.serialNumber}</div> : null}</td>
                    <td><span className={`badge badge-${SERVICE_STATUS_TONE[r.status] ?? "neutral"}`}>{SERVICE_STATUS_LABEL[r.status] ?? r.status}</span></td>
                    <td className="small muted">{fmtDate(r.createdAt)}{!r.respondedAt && r.status === "SUBMITTED" ? <div style={{ color: "var(--color-danger)", fontWeight: 600 }}>no response</div> : null}</td>
                    <td><a className="btn btn-secondary btn-sm" href={`${r.type === "BREAKDOWN" ? "/admin/breakdowns" : "/admin/service"}/${r.id}`} aria-label={`View details of ${r.reference}`}>View details</a></td>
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
export default function ServiceQueue({ group }: { group: keyof typeof GROUPS }) {
  return <Suspense><Inner group={group} /></Suspense>;
}
