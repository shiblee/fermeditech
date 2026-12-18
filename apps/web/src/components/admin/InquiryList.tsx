"use client";
// Website inquiries: Contact messages, or Tailored advice requests (the advice form) in their own section.
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, fmtDate, Pagination, Select, SkeletonRows } from "@/components/admin/ui";
import { SortTh, useSort } from "@/components/admin/sort";
import { INQUIRY_STATUSES, INQUIRY_STATUS_LABEL as STATUS_LABEL, INQUIRY_STATUS_TONE as STATUS_TONE } from "@/lib/inquiry-status";

interface Row { id: string; reference: string; status: string; subject: string | null; locale: string; createdAt: string; contact: { name: string; email: string } }


const GROUPS = {
  contact: { title: "Contact", search: "Search contact messages", empty: "No contact messages", emptyText: "New messages from the website appear here.", base: "/admin/inquiries" },
  advice: { title: "Tailored advice", search: "Search advice requests", empty: "No advice requests", emptyText: "Requests from the Tailored advice form appear here.", base: "/admin/advice" },
} as const;

function Inner({ group }: { group: keyof typeof GROUPS }) {
  const g = GROUPS[group];
  const sp = useSearchParams();
  const [f, setF] = useState({ q: "", status: sp.get("status") ?? "" });
  const [page, setPage] = useState(1);
  const s = useSort(null, () => setPage(1));
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number; counts: Record<string, number> } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page), group });
    if (s.param) qs.set("sort", s.param);
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/inquiries?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page, group, s.param]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };

  return (
    <>
      <div className="page-header">
        <div><h1>{g.title}</h1></div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="inquiry-toolbar toolbar-search-first">
        <input type="search" aria-label={g.search} placeholder="Reference, subject, name or e-mail…" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
        <Select keepOrder aria-label="Filter by status" value={f.status} onChange={(e) => setFilter({ status: e.target.value })}>
          <option value="">All statuses</option>
          {INQUIRY_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s] ?? s}{data?.counts[s] ? ` (${data.counts[s]})` : ""}</option>)}
        </Select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="mail" title={f.status || f.q ? "Nothing here" : g.empty}>{f.status || f.q ? "No requests match these filters." : g.emptyText}</Empty></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><SortTh s={s} k="reference">Reference</SortTh><SortTh s={s} k="from">From</SortTh><SortTh s={s} k="subject">Subject</SortTh><SortTh s={s} k="status">Status</SortTh><SortTh s={s} k="received">Received</SortTh><th><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{r.reference}</td>
                    <td>{r.contact.name}<div className="muted small">{r.contact.email} · {r.locale.toUpperCase()}</div></td>
                    <td>{r.subject}</td>
                    <td><span className={`badge badge-${STATUS_TONE[r.status] ?? "neutral"}`}>{STATUS_LABEL[r.status] ?? r.status}</span></td>
                    <td className="small muted">{fmtDate(r.createdAt)}</td>
                    <td><a className="btn btn-secondary btn-sm" href={`${g.base}/${r.id}`} aria-label={`View details of ${r.reference}`}>View details</a></td>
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

export function InquiryList({ group }: { group: keyof typeof GROUPS }) {
  return <Suspense><Inner group={group} /></Suspense>;
}
