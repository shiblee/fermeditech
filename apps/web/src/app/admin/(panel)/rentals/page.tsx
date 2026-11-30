"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Empty, Pagination, SkeletonRows } from "@/components/admin/ui";
import { RENTAL_STATUS_LABEL, RENTAL_STATUS_TONE } from "@/components/admin/rental-labels";
import { Icon } from "@/components/Icon";

interface Row { id: string; reference: string; status: string; startsAt: string; lastDay: string; deliveryMethod: string; customer: { id: string; name: string; email: string }; products: string[]; allocated: boolean; overdue: boolean }
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

export default function Rentals() {
  const can = useCan();
  const [f, setF] = useState({ q: "", view: "open", status: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number; counts: Record<string, number> } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/rentals?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };
  return (
    <>
      <div className="page-header">
        <div><h1>Rentals</h1><p>Bookings, hand-overs, returns and inspections. Units cannot be double-booked.</p></div>
        <div className="btn-row">
          <a className="btn btn-secondary" href="/admin/rentals/calendar"><Icon name="calendar" />Planning board</a>
          {can("rentals.create") ? <a className="btn btn-primary" href="/admin/rentals/new"><Icon name="plus" />New booking</a> : null}
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="btn-row" style={{ marginBottom: 12 }}>
        {[["open", "Open"], ["goingOut", "Going out (7 days)"], ["returnsDue", "Returns due (7 days)"], ["all", "All"]].map(([v, label]) => (
          <button key={v} className={`btn btn-sm ${f.view === v && !f.status ? "btn-primary" : "btn-secondary"}`} onClick={() => setFilter({ view: v!, status: "" })}>{label}</button>
        ))}
        {data?.counts.REQUESTED ? <button className={`btn btn-sm ${f.status === "REQUESTED" ? "btn-primary" : "btn-secondary"}`} onClick={() => setFilter({ status: "REQUESTED" })}>New requests ({data.counts.REQUESTED})</button> : null}
      </div>
      <div className="toolbar"><input type="search" aria-label="Search rentals" placeholder="Reference or customer…" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} /></div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="truck" title="No rentals" /></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Reference</th><th>Customer</th><th>Equipment</th><th>Period</th><th>Status</th></tr></thead>
              <tbody>{data.items.map((r) => (
                <tr key={r.id}>
                  <td><a href={`/admin/rentals/${r.id}`} className="mono" style={{ fontWeight: 700 }}>{r.reference}</a><div className="small muted">{r.deliveryMethod === "DELIVERY" ? "Delivery" : "Pick-up"}</div></td>
                  <td className="small">{r.customer.name}<div className="muted">{r.customer.email}</div></td>
                  <td className="small">{r.products.join(", ")}{!r.allocated && ["REQUESTED", "QUOTED"].includes(r.status) ? <div><span className="badge badge-warning">units not allocated</span></div> : null}</td>
                  <td className="small">{day(r.startsAt)} – {day(r.lastDay)}{r.overdue ? <div><span className="badge badge-danger">overdue</span></div> : null}</td>
                  <td><span className={`badge badge-${RENTAL_STATUS_TONE[r.status]}`}>{RENTAL_STATUS_LABEL[r.status] ?? r.status}</span></td>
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
