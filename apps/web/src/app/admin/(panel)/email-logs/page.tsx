"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Empty, fmtDate, Pagination, Select, SkeletonRows, useToast } from "@/components/admin/ui";
import { SortTh, useSort } from "@/components/admin/sort";

interface Row { id: string; recipient: string; templateKey: string; locale: string; subject: string | null; status: string; retryCount: number; failureReason: string | null; sentAt: string | null; createdAt: string; relatedType: string | null }
const TONE: Record<string, string> = { QUEUED: "info", SENDING: "info", SENT: "success", FAILED: "danger", SKIPPED: "neutral" };

export default function EmailLogs() {
  const can = useCan();
  const toast = useToast();
  const [f, setF] = useState({ q: "", status: "" });
  const [page, setPage] = useState(1);
  const s = useSort(null, () => setPage(1));
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number; counts: Record<string, number>; transport: string } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    if (s.param) qs.set("sort", s.param);
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/email-logs?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page, s.param]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  return (
    <>
      <div className="page-header"><div><h1>E-mail log</h1></div></div>
      {data?.transport === "outbox" ? <Alert tone="warning">No mail server is configured (SMTP_URL). E-mails are written to the development outbox folder and not delivered.</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="toolbar">
        <input type="search" aria-label="Search e-mails" placeholder="Recipient, template or subject…" value={f.q} onChange={(e) => { setF({ ...f, q: e.target.value }); setPage(1); }} />
        <Select aria-label="Status" value={f.status} onChange={(e) => { setF({ ...f, status: e.target.value }); setPage(1); }}>
          <option value="">Any status</option>{["QUEUED", "SENT", "FAILED"].map((s) => <option key={s} value={s}>{s.toLowerCase()}{data?.counts[s] ? ` (${data.counts[s]})` : ""}</option>)}
        </Select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="mail" title="No e-mails yet" /></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><SortTh s={s} k="recipient">Recipient</SortTh><SortTh s={s} k="subject">Subject / template</SortTh><SortTh s={s} k="status">Status</SortTh><SortTh s={s} k="created">Created</SortTh><th /></tr></thead>
              <tbody>{data.items.map((r) => (
                <tr key={r.id}>
                  <td className="small">{r.recipient}<div className="muted">{r.locale.toUpperCase()}</div></td>
                  <td className="small">{r.subject ?? <span className="muted">(not yet rendered)</span>}<div className="mono muted">{r.templateKey}</div></td>
                  <td><span className={`badge badge-${TONE[r.status]}`}>{r.status.toLowerCase()}</span>{r.retryCount ? <div className="small muted">{r.retryCount} attempt(s)</div> : null}{r.failureReason ? <div className="small" style={{ color: "var(--color-danger)" }}>{r.failureReason.slice(0, 120)}</div> : null}</td>
                  <td className="small muted">{fmtDate(r.createdAt)}{r.sentAt ? <div>sent {fmtDate(r.sentAt)}</div> : null}</td>
                  <td>{r.status === "QUEUED" && can("email_logs.manage") ? <button className="btn btn-secondary btn-sm" onClick={async () => { try { await api(`/admin/email-logs/${r.id}/retry`, { method: "POST" }); toast("Retried"); load(); } catch (e) { toast(errorText(e), true); } }}>Send now</button> : null}</td>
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
