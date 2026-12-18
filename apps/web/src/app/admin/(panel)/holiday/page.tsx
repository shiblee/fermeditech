"use client";
// Holiday oxygen requests: the same list as Maintenance and repair and Breakdowns (status filter and search on one line, newest first).
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, fmtDate, Pagination, Select, SkeletonRows } from "@/components/admin/ui";
import { SortTh, useSort } from "@/components/admin/sort";
import { HOLIDAY_STATUS_LABEL, HOLIDAY_STATUS_TONE } from "@/components/admin/holiday-labels";

interface Row { id: string; reference: string; status: string; contact: { name: string; email: string }; travelFrom: string; travelTo: string; createdAt: string }
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function Holiday() {
  const [f, setF] = useState({ q: "", status: "" });
  const [page, setPage] = useState(1);
  const s = useSort(null, () => setPage(1));
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number; counts: Record<string, number>; statuses: string[] } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    if (s.param) qs.set("sort", s.param);
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/holiday?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page, s.param]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };

  return (
    <>
      <div className="page-header"><div><h1>Holiday oxygen</h1></div></div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="inquiry-toolbar toolbar-search-first">
        <input type="search" aria-label="Search holiday requests" placeholder="Reference, customer or e-mail…" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
        <Select keepOrder aria-label="Filter by status" value={f.status} onChange={(e) => setFilter({ status: e.target.value })}>
          <option value="">All statuses</option>
          {(data?.statuses ?? []).map((s) => <option key={s} value={s}>{HOLIDAY_STATUS_LABEL[s] ?? s}{data?.counts[s] ? ` (${data.counts[s]})` : ""}</option>)}
        </Select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="plane" title="Nothing here">{f.status || f.q ? "No requests match these filters." : "No requests yet."}</Empty></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><SortTh s={s} k="reference">Reference</SortTh><SortTh s={s} k="customer">Customer</SortTh><SortTh s={s} k="travel">Travel</SortTh><SortTh s={s} k="status">Status</SortTh><SortTh s={s} k="received">Received</SortTh><th><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>{data.items.map((h) => (
                <tr key={h.id}>
                  <td><span className="mono" style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{h.reference}</span></td>
                  <td className="small">{h.contact.name}<div className="muted">{h.contact.email}</div></td>
                  <td className="small">{day(h.travelFrom)} – {day(h.travelTo)}</td>
                  <td><span className={`badge badge-${HOLIDAY_STATUS_TONE[h.status] ?? "neutral"}`}>{HOLIDAY_STATUS_LABEL[h.status] ?? h.status}</span></td>
                  <td className="small muted">{fmtDate(h.createdAt)}</td>
                  <td><a className="btn btn-secondary btn-sm" href={`/admin/holiday/${h.id}`} aria-label={`View details of ${h.reference}`}>View details</a></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
