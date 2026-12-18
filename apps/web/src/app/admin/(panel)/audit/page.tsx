"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Dialog, Empty, fmtDate, Pagination, Select, SkeletonRows } from "@/components/admin/ui";
import { SortTh, useSort } from "@/components/admin/sort";

interface Log { id: number; action: string; entityType: string; entityId: string; changes: unknown; ip: string | null; createdAt: string; actor: { name: string; email: string } | null }

export default function AuditPage() {
  const [data, setData] = useState<{ items: Log[]; total: number; pageCount: number } | null>(null);
  const [page, setPage] = useState(1);
  const s = useSort(null, () => setPage(1));
  const [q, setQ] = useState("");
  const [entityType, setEntityType] = useState("");
  const [detail, setDetail] = useState<Log | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page), pageSize: "50", ...(q ? { q } : {}), ...(entityType ? { entityType } : {}) });
    if (s.param) qs.set("sort", s.param);
    api(`/admin/audit-logs?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [page, q, entityType, s.param]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Audit log</h1>
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="toolbar">
        <input type="search" aria-label="Search actions" placeholder="Search action or record id…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <Select aria-label="Record type" value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }}>
          <option value="">All record types</option>
          {["page", "page_translation", "menu", "setting", "media", "user", "language", "translation_string"].map((t) => <option key={t} value={t}>{t.replace(/_/g, " ")}</option>)}
        </Select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty title="No entries" /></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><SortTh s={s} k="when" scope="col">When</SortTh><SortTh s={s} k="who" scope="col">Who</SortTh><SortTh s={s} k="action" scope="col">Action</SortTh><SortTh s={s} k="record" scope="col">Record</SortTh><th scope="col"><span className="visually-hidden">Details</span></th></tr></thead>
              <tbody>
                {data.items.map((l) => (
                  <tr key={l.id}>
                    <td className="small" style={{ whiteSpace: "nowrap" }}>{fmtDate(l.createdAt)}</td>
                    <td className="small">{l.actor ? l.actor.name : "System"}</td>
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
