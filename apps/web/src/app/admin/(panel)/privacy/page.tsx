"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, fmtDate, Pagination, SkeletonRows } from "@/components/admin/ui";

const PRIV_TYPE: Record<string, string> = { ACCESS: "Access", RECTIFICATION: "Rectification", ERASURE: "Erasure", RESTRICTION: "Restriction", PORTABILITY: "Portability", OBJECTION: "Objection" };
interface R { id: string; reference: string; type: string; email: string; status: string; dueAt: string; createdAt: string; source: string }
const STATUS: Record<string, [string, string]> = { RECEIVED: ["Awaiting e-mail confirmation", "neutral"], IDENTITY_VERIFIED: ["Confirmed, to handle", "info"], IN_PROGRESS: ["In progress", "warning"], COMPLETED: ["Completed", "success"], REJECTED: ["Rejected", "neutral"] };

export default function Privacy() {
  const [state, setState] = useState("open");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: R[]; total: number; pageCount: number } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api(`/admin/privacy?state=${state}&page=${page}`).then(setData).catch((e) => setError(errorText(e))), [state, page]);
  useEffect(() => { void load(); }, [load]);
  return (
    <>
      <div className="page-header"><div><h1>Privacy requests</h1><p>GDPR requests (access, erasure, …). The legal deadline is one month after receipt.</p></div></div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="btn-row" style={{ marginBottom: 12 }}>{[["open", "Open"], ["closed", "Closed"], ["all", "All"]].map(([v, l]) => <button key={v} className={`btn btn-sm ${state === v ? "btn-primary" : "btn-secondary"}`} onClick={() => { setState(v!); setPage(1); }}>{l}</button>)}</div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="shield" title="No requests" /></div> : (
        <>
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Reference</th><th>Type</th><th>Requester</th><th>Status</th><th>Due</th></tr></thead>
            <tbody>{data.items.map((r) => {
              const open = !["COMPLETED", "REJECTED"].includes(r.status);
              const overdue = open && new Date(r.dueAt) < new Date();
              const soon = open && new Date(r.dueAt).getTime() - Date.now() < 7 * 86_400_000;
              return (
                <tr key={r.id}>
                  <td><a href={`/admin/privacy/${r.id}`} className="mono" style={{ fontWeight: 700 }}>{r.reference}</a><div className="small muted">via {r.source}</div></td>
                  <td>{PRIV_TYPE[r.type]}</td>
                  <td className="small">{r.email}</td>
                  <td><span className={`badge badge-${STATUS[r.status]![1]}`}>{STATUS[r.status]![0]}</span></td>
                  <td className="small" style={overdue ? { color: "var(--color-danger)", fontWeight: 700 } : soon ? { color: "var(--color-warning-text)", fontWeight: 600 } : undefined}>{fmtDate(r.dueAt)}{overdue ? " · overdue" : ""}</td>
                </tr>
              );
            })}</tbody>
          </table></div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
    </>
  );
}
