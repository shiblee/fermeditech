"use client";
// Jobs: every repair job of every customer, newest first. "New repair job" starts by choosing the customer.
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, Pagination, Select, SkeletonRows } from "@/components/admin/ui";
import { SortTh, useSort } from "@/components/admin/sort";
import { fmtDay, INVOICE_STATUSES, INVOICE_TONE, JOB_STATUSES, label, STATUS_TONE } from "@/components/admin/CustomerPortalAdmin";

interface Row {
  id: string; orderNumber: string; status: string; invoiceStatus: string; pickupDate: string | null; deliveryDate: string | null; devices: number;
  customer: { kind: "person" | "organization"; id: string; name: string } | null; location: string | null;
}
interface Page { items: Row[]; total: number; pageCount: number; counts: Record<string, number>; customer: { kind: "person" | "organization"; id: string; name: string } | null }

export default function JobsPage() {
  const [f, setF] = useState(() => ({ q: "", status: "", invoice: "", customer: typeof location !== "undefined" ? new URLSearchParams(location.search).get("customer") ?? "" : "" }));
  const [page, setPage] = useState(1);
  const s = useSort(null, () => setPage(1));
  const [data, setData] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    if (s.param) qs.set("sort", s.param);
    Object.entries(f).forEach(([k, v]) => { if (v) qs.set(k, v); });
    api<Page>(`/admin/repair-jobs?${qs}`).then((d) => { setData(d); setError(""); }).catch((e) => setError(errorText(e)));
  }, [f, page, s.param]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };
  const clearCustomer = () => { setFilter({ customer: "" }); history.replaceState(null, "", "/admin/jobs"); };
  const who = data?.customer;
  const all = data ? Object.values(data.counts).reduce((a, n) => a + n, 0) : 0;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{who ? `Jobs of ${who.name}` : "Jobs"}</h1>
          {who ? (
            <p className="muted" style={{ margin: 0 }}>
              Repair jobs of this {who.kind === "person" ? "customer" : "organisation"}. <a href={who.kind === "person" ? `/admin/customer-accounts/${who.id}` : `/admin/customers/${who.id}`}>Customer details</a>
            </p>
          ) : null}
        </div>
        <a className="btn btn-primary" href={f.customer ? `/admin/jobs/new?customer=${f.customer}` : "/admin/jobs/new"}>New repair job</a>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="inquiry-toolbar toolbar-search-first">
        <input type="search" aria-label="Search jobs" placeholder="Order number, customer or contact…" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
        <Select keepOrder aria-label="Filter by status" value={f.status} onChange={(e) => setFilter({ status: e.target.value })}>
          <option value="">All statuses{data ? ` (${all})` : ""}</option>
          {JOB_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}{data ? ` (${data.counts[s.value] ?? 0})` : ""}</option>)}
        </Select>
        <Select keepOrder aria-label="Filter by invoice" value={f.invoice} onChange={(e) => setFilter({ invoice: e.target.value })}>
          <option value="">All invoices</option>
          {INVOICE_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
        {who ? (
          <span className="badge badge-info" style={{ alignSelf: "center", padding: "6px 6px 6px 12px", gap: 6 }}>
            Customer: {who.name}
            <button type="button" onClick={clearCustomer} aria-label="Show the jobs of all customers"
              style={{ border: 0, background: "none", cursor: "pointer", color: "inherit", fontSize: 16, lineHeight: 1, padding: "0 4px" }}>×</button>
          </span>
        ) : null}
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? (
        <div className="card"><Empty icon="wrench" title="No repair jobs">{f.q || f.status || f.invoice ? "No jobs match these filters." : who ? `${who.name} has no repair jobs yet. Add one with “New repair job”.` : "Add the first one with “New repair job”."}</Empty></div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><SortTh s={s} k="order">Order number</SortTh><SortTh s={s} k="customer">Customer</SortTh><SortTh s={s} k="pickup">Pickup</SortTh><SortTh s={s} k="delivery">Delivery</SortTh><SortTh s={s} k="devices">Devices</SortTh><SortTh s={s} k="status">Status</SortTh><SortTh s={s} k="invoice">Invoice</SortTh><th><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {data.items.map((j) => (
                  <tr key={j.id}>
                    <td><a href={`/admin/jobs/${j.id}`}><strong>{j.orderNumber ? `#${j.orderNumber}` : "—"}</strong></a></td>
                    <td>
                      {j.customer ? <a href={j.customer.kind === "person" ? `/admin/customer-accounts/${j.customer.id}` : `/admin/customers/${j.customer.id}`}>{j.customer.name}</a> : <span className="muted">—</span>}
                      {j.location ? <div className="small muted">{j.location}</div> : null}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>{fmtDay(j.pickupDate)}</td>
                    <td style={{ whiteSpace: "nowrap" }}>{fmtDay(j.deliveryDate)}</td>
                    <td>{j.devices}</td>
                    <td><span className={`badge ${STATUS_TONE[j.status]}`}>{label(JOB_STATUSES, j.status)}</span></td>
                    <td><span className={`badge ${INVOICE_TONE[j.invoiceStatus]}`}>{label(INVOICE_STATUSES, j.invoiceStatus)}</span></td>
                    <td><a className="btn btn-secondary btn-sm" href={`/admin/jobs/${j.id}`}>Edit</a></td>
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
