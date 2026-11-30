"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Empty, Pagination, SkeletonRows } from "@/components/admin/ui";
import { country, HOLIDAY_STATUS_LABEL, HOLIDAY_STATUS_TONE } from "@/components/admin/holiday-labels";
import { Icon } from "@/components/Icon";

interface Row { id: string; reference: string; status: string; customer: { name: string; email: string }; destinationCountry: string; destinationCity: string; travelFrom: string; travelTo: string; isFlying: boolean; covered: boolean; daysToDeparture: number }
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

export default function Holiday() {
  const can = useCan();
  const [f, setF] = useState({ q: "", view: "open" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page), view: f.view, ...(f.q ? { q: f.q } : {}) });
    api(`/admin/holiday?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  return (
    <>
      <div className="page-header">
        <div><h1>Holiday oxygen</h1><p>Requests sorted by departure date. Uncovered destinations are never confirmed automatically.</p></div>
        {can("destinations.view") ? <a className="btn btn-secondary" href="/admin/destinations"><Icon name="globe" />Destinations</a> : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="btn-row" style={{ marginBottom: 12 }}>
        {[["open", "Open"], ["departing", "Departing within 14 days"], ["all", "All"]].map(([v, l]) => <button key={v} className={`btn btn-sm ${f.view === v ? "btn-primary" : "btn-secondary"}`} onClick={() => { setF({ ...f, view: v! }); setPage(1); }}>{l}</button>)}
      </div>
      <div className="toolbar"><input type="search" aria-label="Search" placeholder="Reference, customer or town…" value={f.q} onChange={(e) => { setF({ ...f, q: e.target.value }); setPage(1); }} /></div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="plane" title="No requests" /></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Reference</th><th>Traveller</th><th>Destination</th><th>Travel</th><th>Status</th></tr></thead>
              <tbody>{data.items.map((h) => (
                <tr key={h.id}>
                  <td><a href={`/admin/holiday/${h.id}`} className="mono" style={{ fontWeight: 700 }}>{h.reference}</a></td>
                  <td className="small">{h.customer.name}<div className="muted">{h.customer.email}</div></td>
                  <td className="small">{h.destinationCity}, {country(h.destinationCountry)}{!h.covered ? <div><span className="badge badge-warning">not covered</span></div> : null}</td>
                  <td className="small">{day(h.travelFrom)} – {day(h.travelTo)}{h.isFlying ? " ✈︎" : ""}<div className={h.daysToDeparture <= 7 && !["COMPLETED", "DECLINED", "CANCELLED", "DELIVERED", "COLLECTION"].includes(h.status) ? "" : "muted"} style={h.daysToDeparture <= 7 && !["COMPLETED", "DECLINED", "CANCELLED", "DELIVERED", "COLLECTION"].includes(h.status) ? { color: "var(--color-danger)", fontWeight: 600 } : undefined}>{h.daysToDeparture >= 0 ? `departs in ${h.daysToDeparture} d` : "travelling / back"}</div></td>
                  <td><span className={`badge badge-${HOLIDAY_STATUS_TONE[h.status]}`}>{HOLIDAY_STATUS_LABEL[h.status]}</span></td>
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
