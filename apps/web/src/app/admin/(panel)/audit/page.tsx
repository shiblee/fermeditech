"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Dialog, Empty, fmtDate, Pagination, SkeletonRows } from "@/components/admin/ui";

interface Log { id: number; action: string; entityType: string; entityId: string; changes: unknown; ip: string | null; createdAt: string; actor: { firstName: string; lastName: string; email: string } | null }

export default function AuditPage() {
  const [data, setData] = useState<{ items: Log[]; total: number; pageCount: number } | null>(null);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [entityType, setEntityType] = useState("");
  const [detail, setDetail] = useState<Log | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page), pageSize: "50", ...(q ? { q } : {}), ...(entityType ? { entityType } : {}) });
    api(`/admin/audit-logs?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [page, q, entityType]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Audit log</h1>
          <p>Every privileged change, with who made it and when. Passwords and secrets are redacted.</p>
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="toolbar">
        <input type="search" aria-label="Search actions" placeholder="Search action or record id…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select aria-label="Record type" value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }}>
          <option value="">All record types</option>
          {["page", "page_translation", "menu", "setting", "media", "user", "role", "language", "translation_string", "announcement"].map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
        </select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty title="No entries" /></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">Action</th><th scope="col">Record</th><th scope="col"><span className="visually-hidden">Details</span></th></tr></thead>
              <tbody>
                {data.items.map((l) => (
                  <tr key={l.id}>
                    <td className="small" style={{ whiteSpace: "nowrap" }}>{fmtDate(l.createdAt)}</td>
                    <td className="small">{l.actor ? `${l.actor.firstName} ${l.actor.lastName}` : "System"}</td>
                    <td className="mono">{l.action}</td>
                    <td className="small muted mono">{l.entityType} · {l.entityId.slice(0, 13)}</td>
                    <td>{l.changes ? <button className="btn btn-ghost btn-sm" onClick={() => setDetail(l)}>Details</button> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
      <Dialog open={Boolean(detail)} onClose={() => setDetail(null)} title={detail?.action ?? ""} wide>
        {detail ? (
          <>
            <p className="small muted">{fmtDate(detail.createdAt)} · {detail.actor?.email ?? "System"} · IP {detail.ip ?? "—"}</p>
            <pre className="mono" style={{ whiteSpace: "pre-wrap", background: "#f6f9fc", padding: 16, borderRadius: 8, maxHeight: 420, overflow: "auto" }}>{JSON.stringify(detail.changes, null, 2)}</pre>
          </>
        ) : null}
      </Dialog>
    </>
  );
}
