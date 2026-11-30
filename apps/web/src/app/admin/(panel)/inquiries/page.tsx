"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, fmtDate, Pagination, SkeletonRows } from "@/components/admin/ui";

interface Row { id: string; reference: string; type: string; status: string; priority: string; subject: string | null; locale: string; createdAt: string; customer: { name: string; email: string }; assignee: { firstName: string; lastName: string } | null }

const STATUS_LABEL: Record<string, string> = { NEW: "New", IN_PROGRESS: "In progress", AWAITING_CUSTOMER: "Awaiting customer", RESOLVED: "Resolved", CONVERTED: "Converted", CLOSED: "Closed", SPAM: "Spam" };
const STATUS_TONE: Record<string, string> = { NEW: "info", IN_PROGRESS: "warning", AWAITING_CUSTOMER: "warning", RESOLVED: "success", CONVERTED: "success", CLOSED: "neutral", SPAM: "danger" };
const TYPE_LABEL: Record<string, string> = { CONTACT: "Contact", PRODUCT_INFO: "Product info", SALES_QUOTE: "Quotation", RENTAL: "Rental", MAINTENANCE: "Maintenance", REPAIR: "Repair", BREAKDOWN: "Breakdown", HOLIDAY: "Holiday", TRAINING: "Training", CONSULTATION: "Consultation" };

function Inner() {
  const sp = useSearchParams();
  const [f, setF] = useState({ q: "", status: sp.get("status") ?? "", type: "", assigned: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number; counts: Record<string, number> } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/inquiries?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };

  return (
    <>
      <div className="page-header">
        <div><h1>Inquiries</h1><p>Messages from the website forms. Every inquiry has a reference number and a status.</p></div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {data ? (
        <div className="btn-row" style={{ marginBottom: 12 }}>
          {["", "NEW", "IN_PROGRESS", "AWAITING_CUSTOMER", "RESOLVED", "CLOSED", "SPAM"].map((s) => (
            <button key={s || "all"} className={`btn btn-sm ${f.status === s ? "btn-primary" : "btn-secondary"}`} onClick={() => setFilter({ status: s })}>
              {s ? STATUS_LABEL[s] : "All open + closed"}{s && data.counts[s] ? ` (${data.counts[s]})` : ""}
            </button>
          ))}
        </div>
      ) : null}
      <div className="toolbar">
        <input type="search" aria-label="Search inquiries" placeholder="Reference, subject, name or e-mail…" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
        <select aria-label="Type" value={f.type} onChange={(e) => setFilter({ type: e.target.value })}><option value="">All types</option>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="Assigned" value={f.assigned} onChange={(e) => setFilter({ assigned: e.target.value })}><option value="">Anyone</option><option value="me">Assigned to me</option><option value="none">Unassigned</option></select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="mail" title="No inquiries">New messages from the website appear here.</Empty></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Reference</th><th>From</th><th>Subject</th><th>Type</th><th>Status</th><th>Assigned</th><th>Received</th></tr></thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id}>
                    <td><a href={`/admin/inquiries/${r.id}`} className="mono" style={{ fontWeight: 600 }}>{r.reference}</a>{r.priority !== "NORMAL" ? <div><span className={`badge badge-${r.priority === "URGENT" || r.priority === "HIGH" ? "danger" : "neutral"}`}>{r.priority.toLowerCase()}</span></div> : null}</td>
                    <td>{r.customer.name}<div className="muted small">{r.customer.email} · {r.locale.toUpperCase()}</div></td>
                    <td>{r.subject}</td>
                    <td className="small">{TYPE_LABEL[r.type] ?? r.type}</td>
                    <td><span className={`badge badge-${STATUS_TONE[r.status] ?? "neutral"}`}>{STATUS_LABEL[r.status] ?? r.status}</span></td>
                    <td className="small">{r.assignee ? `${r.assignee.firstName} ${r.assignee.lastName}` : <span className="muted">—</span>}</td>
                    <td className="small muted">{fmtDate(r.createdAt)}</td>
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

export default function InquiriesPage() {
  return <Suspense><Inner /></Suspense>;
}
