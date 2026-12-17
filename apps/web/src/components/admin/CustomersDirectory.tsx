"use client";
// Customers: everyone the customer portal knows, in one list. New and rejected requests from the website
// (/en/customer/request-access), the people whose request was approved (their account), and organisations
// imported from the old portal. A new request opens to approve or reject it; a customer opens to their page.
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, fmtDate, Pagination, Select, SkeletonRows } from "@/components/admin/ui";
import { RequestDetails, type AccessRequest } from "./CustomerAccessRequests";

interface Row {
  kind: "request" | "person" | "organization"; id: string; name: string; email: string; phone: string;
  status: "PENDING" | "ACTIVE" | "BLOCKED" | "REJECTED"; jobs: number; since: string | null; request: AccessRequest | null;
}
interface Page { items: Row[]; total: number; pageCount: number; counts: Record<string, number> }

const STATUS: Record<string, { label: string; tone: string }> = {
  PENDING: { label: "New request", tone: "warning" },
  ACTIVE: { label: "Active", tone: "success" },
  BLOCKED: { label: "Blocked", tone: "neutral" },
  REJECTED: { label: "Rejected", tone: "neutral" },
};
const KIND: Record<Row["kind"], string> = { request: "Request", person: "Person", organization: "Organisation" };
const href = (r: Row) => (r.kind === "person" ? `/admin/customer-accounts/${r.id}` : r.kind === "organization" ? `/admin/customers/${r.id}` : null);

export function CustomersDirectory() {
  const initialStatus = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("status") ?? "" : "";
  const [f, setF] = useState({ q: "", status: initialStatus });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<AccessRequest | null>(null);
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    if (f.q) qs.set("q", f.q);
    if (f.status) qs.set("status", f.status);
    api<Page>(`/admin/customer-directory?${qs}`).then((d) => { setData(d); setError(""); }).catch((e) => setError(errorText(e)));
  }, [f, page]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };
  const all = data ? Object.values(data.counts).reduce((a, n) => a + n, 0) : 0;
  const pending = data?.counts.PENDING ?? 0;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Customers</h1>
          <p className="muted" style={{ margin: 0 }}>Requests from the website, approved customers and organisations. Repair jobs are added under <a href="/admin/jobs">Jobs</a>.</p>
        </div>
        <a className="btn btn-primary" href="/admin/jobs/new">New repair job</a>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {pending && f.status !== "PENDING" ? (
        <Alert tone="warning">
          {pending === 1 ? "1 new request is" : `${pending} new requests are`} waiting for approval.{" "}
          <button type="button" onClick={() => setFilter({ status: "PENDING" })}
            style={{ background: "none", border: 0, padding: 0, font: "inherit", fontWeight: 600, color: "var(--color-primary)", textDecoration: "underline", cursor: "pointer" }}>Show new requests</button>
        </Alert>
      ) : null}
      <div className="inquiry-toolbar toolbar-search-first">
        <input type="search" aria-label="Search customers" placeholder="Name, e-mail or phone…" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
        <Select keepOrder aria-label="Filter by status" value={f.status} onChange={(e) => setFilter({ status: e.target.value })}>
          <option value="">All customers{data ? ` (${all})` : ""}</option>
          {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}{data ? ` (${data.counts[k] ?? 0})` : ""}</option>)}
        </Select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? (
        <div className="card"><Empty icon="users" title="Nothing here">{f.status || f.q ? "No customers match these filters." : "No customers yet. People ask for access on the website at /en/customer/request-access."}</Empty></div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Name</th><th>E-mail</th><th>Phone</th><th>Status</th><th>Repair jobs</th><th>Since</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {data.items.map((r) => {
                  const link = href(r);
                  return (
                    <tr key={`${r.kind}-${r.id}`} style={r.status === "PENDING" ? { boxShadow: "inset 3px 0 0 var(--color-warning)" } : undefined}>
                      <td>
                        {link ? <a href={link}><strong>{r.name}</strong></a> : <strong>{r.name}</strong>}
                        <div className="small muted">{KIND[r.kind]}</div>
                      </td>
                      <td className="small" style={{ whiteSpace: "nowrap" }}>{r.email || <span className="muted">—</span>}</td>
                      <td className="small" style={{ whiteSpace: "nowrap" }}>{r.phone || <span className="muted">—</span>}</td>
                      <td><span className={`badge badge-${STATUS[r.status]?.tone ?? "neutral"}`}>{STATUS[r.status]?.label ?? r.status}</span></td>
                      <td>{r.kind === "request" ? <span className="muted">—</span> : <a href={`/admin/jobs?customer=${r.kind}:${r.id}`} aria-label={`${r.jobs} repair jobs of ${r.name}`}>{r.jobs}</a>}</td>
                      <td className="small muted" style={{ whiteSpace: "nowrap" }}>{fmtDate(r.since)}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {r.request ? (
                          <button className={`btn btn-sm ${r.status === "PENDING" ? "btn-primary" : "btn-secondary"}`} onClick={() => setOpen(r.request)} aria-label={`${r.status === "PENDING" ? "Review" : "View"} the request from ${r.name}`}>
                            {r.status === "PENDING" ? "Review request" : "View request"}
                          </button>
                        ) : link ? <a className="btn btn-secondary btn-sm" href={link}>Open</a> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
      {open ? <RequestDetails req={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load(); }} /> : null}
    </>
  );
}
