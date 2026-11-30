"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, Pagination, SkeletonRows } from "@/components/admin/ui";
import { MNT_LABEL, OPS_LABEL, REG_LABEL, TONE } from "@/components/admin/device-labels";

interface Row { id: string; reference: string | null; manufacturerName: string; modelName: string; serialNumber: string; registrationStatus: string; operationalStatus: string; maintenanceStatus: string; nextMaintenanceAt: string | null; createdAt: string; customer: { id: string; name: string; email: string }; organization: { id: string; name: string } | null }
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—");

function Inner() {
  const sp = useSearchParams();
  const [f, setF] = useState({ q: "", registration: sp.get("registration") ?? "", maintenance: sp.get("maintenance") ?? "", operational: "", dueWithinDays: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number; counts: Record<string, number> } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/devices?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };
  const queue = (data?.counts.SUBMITTED ?? 0) + (data?.counts.VERIFICATION_PENDING ?? 0);

  return (
    <>
      <div className="page-header">
        <div><h1>Customer devices</h1><p>Registrations from the portal, the device lifecycle, maintenance planning and QR labels.</p></div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {data ? (
        <div className="btn-row" style={{ marginBottom: 12 }}>
          {[["", "All"], ["SUBMITTED", "Submitted"], ["VERIFICATION_PENDING", "Verifying"], ["CORRECTION_REQUESTED", "Awaiting customer"], ["APPROVED", "Approved"], ["REJECTED", "Rejected"]].map(([s, label]) => (
            <button key={s || "all"} className={`btn btn-sm ${f.registration === s ? "btn-primary" : "btn-secondary"}`} onClick={() => setFilter({ registration: s! })}>
              {label}{s && data.counts[s!] ? ` (${data.counts[s!]})` : ""}
            </button>
          ))}
        </div>
      ) : null}
      {queue && !f.registration ? <Alert tone="info"><a href="#" onClick={(e) => { e.preventDefault(); setFilter({ registration: "SUBMITTED" }); }}>{queue} registration{queue === 1 ? "" : "s"} waiting for verification</a> (oldest first).</Alert> : null}
      <div className="toolbar">
        <input type="search" aria-label="Search devices" placeholder="Serial, reference, model, customer…" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
        <select aria-label="Maintenance" value={f.maintenance} onChange={(e) => setFilter({ maintenance: e.target.value })}><option value="">Any maintenance status</option>{Object.entries(MNT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="Use" value={f.operational} onChange={(e) => setFilter({ operational: e.target.value })}><option value="">Any use status</option>{Object.entries(OPS_LABEL).filter(([k]) => k !== "ARCHIVED").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="Next maintenance" value={f.dueWithinDays} onChange={(e) => setFilter({ dueWithinDays: e.target.value })}><option value="">Any maintenance date</option><option value="0">Overdue</option><option value="30">Within 30 days</option><option value="90">Within 90 days</option></select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="device" title="No devices">Registrations from the customer portal appear here.</Empty></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Device</th><th>Serial</th><th>Customer</th><th>Registration</th><th>Use</th><th>Maintenance</th><th>Next</th><th>Received</th></tr></thead>
              <tbody>
                {data.items.map((d) => (
                  <tr key={d.id}>
                    <td><a href={`/admin/devices/${d.id}`} style={{ fontWeight: 600 }}>{d.manufacturerName} {d.modelName}</a><div className="mono muted small">{d.reference}</div></td>
                    <td className="mono">{d.serialNumber}</td>
                    <td className="small">{d.organization ? <><strong>{d.organization.name}</strong><br /></> : null}{d.customer.name}<div className="muted">{d.customer.email}</div></td>
                    <td><span className={`badge badge-${TONE[d.registrationStatus]}`}>{REG_LABEL[d.registrationStatus]}</span></td>
                    <td><span className={`badge badge-${TONE[d.operationalStatus]}`}>{OPS_LABEL[d.operationalStatus]}</span></td>
                    <td>{d.registrationStatus === "APPROVED" ? <span className={`badge badge-${TONE[d.maintenanceStatus]}`}>{MNT_LABEL[d.maintenanceStatus]}</span> : <span className="muted">—</span>}</td>
                    <td className="small">{day(d.nextMaintenanceAt)}</td>
                    <td className="small muted">{day(d.createdAt)}</td>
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
export default function DevicesAdmin() {
  return <Suspense><Inner /></Suspense>;
}
