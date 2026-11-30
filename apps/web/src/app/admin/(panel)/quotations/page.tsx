"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Empty, Pagination, SkeletonRows } from "@/components/admin/ui";
import { NewQuotationDialog } from "@/components/admin/NewQuotationDialog";
import { QUOTE_STATUS_LABEL, QUOTE_STATUS_TONE, SOURCE_LABEL } from "@/components/admin/quote-labels";
import { eur } from "@/components/admin/service-labels";
import { Icon } from "@/components/Icon";

interface Row { id: string; reference: string; version: number; title: string; status: string; sourceType: string; totalCents: number; validUntil: string; sentAt: string | null; createdAt: string; customer: { id: string; name: string; email: string } }
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—");

function Inner() {
  const can = useCan();
  const sp = useSearchParams();
  const [f, setF] = useState({ q: "", status: sp.get("status") ?? "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number; counts: Record<string, number> } | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/quotations?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };
  return (
    <>
      <div className="page-header">
        <div><h1>Quotations</h1><p>Sales, rental and service quotations. Prices in euros; sending needs approval.</p></div>
        {can("quotations.create") ? <button className="btn btn-primary" onClick={() => setCreating(true)}><Icon name="plus" />New quotation</button> : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {data ? (
        <div className="btn-row" style={{ marginBottom: 12 }}>
          {["", "DRAFT", "PENDING_APPROVAL", "SENT", "ACCEPTED", "DECLINED", "EXPIRED"].map((s) => (
            <button key={s || "all"} className={`btn btn-sm ${f.status === s ? "btn-primary" : "btn-secondary"}`} onClick={() => setFilter({ status: s })}>{s ? QUOTE_STATUS_LABEL[s] : "All"}{s && data.counts[s] ? ` (${data.counts[s]})` : ""}</button>
          ))}
        </div>
      ) : null}
      <div className="toolbar"><input type="search" aria-label="Search quotations" placeholder="Reference, title or customer…" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} /></div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="clipboard" title="No quotations" /></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Reference</th><th>Customer</th><th>Kind</th><th style={{ textAlign: "right" }}>Total incl. VAT</th><th>Status</th><th>Valid until</th></tr></thead>
              <tbody>{data.items.map((q) => (
                <tr key={q.id}>
                  <td><a href={`/admin/quotations/${q.id}`} className="mono" style={{ fontWeight: 700 }}>{q.reference}</a><div className="small">{q.title || <span className="muted">Untitled</span>}</div></td>
                  <td className="small">{q.customer.name}<div className="muted">{q.customer.email}</div></td>
                  <td className="small">{SOURCE_LABEL[q.sourceType] ?? q.sourceType}</td>
                  <td style={{ textAlign: "right" }} className="mono">{eur(q.totalCents)}</td>
                  <td><span className={`badge badge-${QUOTE_STATUS_TONE[q.status]}`}>{QUOTE_STATUS_LABEL[q.status] ?? q.status}</span></td>
                  <td className="small">{day(q.validUntil)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
      <NewQuotationDialog open={creating} onClose={() => setCreating(false)} />
    </>
  );
}
export default function QuotationsPage() {
  return <Suspense><Inner /></Suspense>;
}
