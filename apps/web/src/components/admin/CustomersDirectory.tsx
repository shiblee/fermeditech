"use client";
// Customers: everyone the customer portal knows, in one list. New and rejected requests from the website
// (/en/customer/request-access), the people whose request was approved (their account), and organisations
// imported from the old portal. A new request opens to approve or reject it; a customer opens to their page.
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { Alert, Dialog, Empty, Pagination, Select, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { CompanyField, makePassword, PASSWORD_MIN, PasswordField, useCompanies } from "@/components/admin/CustomerPortalAdmin";
import { SortTh, useSort } from "@/components/admin/sort";
import { RequestDetails, type AccessRequest } from "./CustomerAccessRequests";

interface Row {
  kind: "request" | "person" | "organization"; id: string; name: string; email: string; phone: string; city?: string; company?: string; companyLogo?: string | null; password?: string;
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
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const [f, setF] = useState({ q: "", status: params?.get("status") ?? "", company: params?.get("company") ?? "" });
  const companies = useCompanies();
  const [page, setPage] = useState(1);
  const s = useSort(null, () => setPage(1));
  const [data, setData] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<AccessRequest | null>(null);
  const [adding, setAdding] = useState(false);
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    if (s.param) qs.set("sort", s.param);
    if (f.q) qs.set("q", f.q);
    if (f.status) qs.set("status", f.status);
    if (f.company) qs.set("company", f.company);
    api<Page>(`/admin/customer-directory?${qs}`).then((d) => { setData(d); setError(""); }).catch((e) => setError(errorText(e)));
  }, [f, page, s.param]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };
  const all = data ? Object.values(data.counts).reduce((a, n) => a + n, 0) : 0;
  const pending = data?.counts.PENDING ?? 0;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Customers</h1>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>New customer</button>
        </div>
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
        <input type="search" aria-label="Search customers" placeholder="Name, e-mail, phone, city or company…" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
        {companies?.length ? (
          <Select keepOrder aria-label="Filter by company" value={f.company} onChange={(e) => setFilter({ company: e.target.value })}>
            <option value="">All companies</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        ) : null}
        <Select keepOrder aria-label="Filter by status" value={f.status} onChange={(e) => setFilter({ status: e.target.value })}>
          <option value="">All customers{data ? ` (${all})` : ""}</option>
          {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}{data ? ` (${data.counts[k] ?? 0})` : ""}</option>)}
        </Select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? (
        <div className="card"><Empty icon="users" title="Nothing here">{f.status || f.q || f.company ? "No customers match these filters." : "No customers yet. People ask for access on the website at /en/customer/request-access."}</Empty></div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data tight">
              <thead><tr><SortTh s={s} k="company">Logo</SortTh><SortTh s={s} k="name">Name / company</SortTh><SortTh s={s} k="email">E-mail</SortTh><SortTh s={s} k="phone">Phone</SortTh><SortTh s={s} k="city">City</SortTh><th>Password</th><SortTh s={s} k="jobs">Jobs</SortTh><SortTh s={s} k="status">Status</SortTh><th><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {data.items.map((r) => {
                  const link = href(r);
                  return (
                    <tr key={`${r.kind}-${r.id}`} style={r.status === "PENDING" ? { boxShadow: "inset 3px 0 0 var(--color-warning)" } : undefined}>
                      <td>
                        <span style={{ display: "grid", placeItems: "center", width: 80, height: 36, background: "#fff", border: "1px solid var(--color-border)", borderRadius: 8 }}>
                          {r.companyLogo ? <img src={r.companyLogo} alt={r.company ?? ""} title={r.company} style={{ maxWidth: 70, maxHeight: 28 }} /> : <span className="muted small">—</span>}
                        </span>
                      </td>
                      <td>
                        <strong>{r.name}</strong>
                        <div className="small muted">{r.company || KIND[r.kind]}</div>
                      </td>
                      <td className="small" style={{ overflowWrap: "anywhere", minWidth: 140 }}>{r.email ? <>{r.email.split("@")[0]}@<wbr />{r.email.split("@").slice(1).join("@")}</> : <span className="muted">—</span>}</td>
                      <td className="small" style={{ whiteSpace: "nowrap" }}>{r.phone || <span className="muted">—</span>}</td>
                      <td className="small">{r.city || <span className="muted">—</span>}</td>
                      <td className="small mono" style={{ whiteSpace: "nowrap" }}>{r.kind === "person" ? (r.password || <span className="muted">not set</span>) : <span className="muted">—</span>}</td>
                      <td className="small">{r.kind === "person"
                        ? (r.jobs ? <a href={`/admin/jobs?customer=person:${r.id}`} title={`Show the jobs of ${r.name}`}>{r.jobs}</a> : "0")
                        : <span className="muted">—</span>}</td>
                      <td><span className={`badge badge-${STATUS[r.status]?.tone ?? "neutral"}`}>{STATUS[r.status]?.label ?? r.status}</span></td>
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
      {adding ? <NewCustomer onClose={() => setAdding(false)} /> : null}
      {open ? <RequestDetails req={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load(); }} /> : null}
    </>
  );
}

/** The admin adds a customer directly (a personal account, like an approved request), then opens their page. */
function NewCustomer({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const companies = useCompanies();
  const [v, setV] = useState({ name: "", email: "", phone: "", companyId: "", address: "", postalCode: "", city: "", contactPerson: "", facilityManager: "", password: makePassword() });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof v>) => { setV({ ...v, ...p }); setErrors({}); };
  const save = async () => {
    const e: Record<string, string> = {};
    if (v.name.trim().length < 2) e.name = "Enter the name (at least 2 characters).";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) e.email = "Enter a valid e-mail address.";
    if (v.password.length < PASSWORD_MIN) e.password = `Use at least ${PASSWORD_MIN} characters.`;
    if (Object.keys(e).length) { setErrors(e); return; }
    setBusy(true);
    try {
      const r = await api<{ id: string }>("/admin/customer-accounts", { method: "POST", body: v });
      window.location.href = `/admin/customer-accounts/${r.id}`;
    } catch (err) {
      const details = err instanceof ApiError && Array.isArray(err.details) ? (err.details as { path: string; message: string }[]) : [];
      if (details.length) setErrors(Object.fromEntries(details.map((d) => [d.path, d.message])));
      else toast(errorText(err), true);
      setBusy(false);
    }
  };
  return (
    <Dialog open onClose={onClose} title="New customer" footer={<>
      <button className="btn btn-secondary" disabled={busy} onClick={onClose}>Cancel</button>
      <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Add customer"}</button>
    </>}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
        <TextField label="Name" required max={200} value={v.name} onChange={(name) => set({ name })} error={errors.name} />
        <CompanyField value={v.companyId} onChange={(companyId) => set({ companyId })} companies={companies} />
        <TextField label="E-mail" type="email" required max={200} value={v.email} onChange={(email) => set({ email })} error={errors.email} hint="The customer signs in to the customer portal with this address." />
        <TextField label="Phone" type="tel" max={60} value={v.phone} onChange={(phone) => set({ phone })} error={errors.phone} />
        <TextField label="Address" max={200} value={v.address} onChange={(address) => set({ address })} error={errors.address} />
        <div className="grid grid-2">
          <TextField label="Postal code" max={20} value={v.postalCode} onChange={(postalCode) => set({ postalCode })} error={errors.postalCode} />
          <TextField label="City" max={100} value={v.city} onChange={(city) => set({ city })} error={errors.city} />
          <TextField label="Contact person" max={200} value={v.contactPerson} onChange={(contactPerson) => set({ contactPerson })} error={errors.contactPerson} />
          <TextField label="Facility manager" max={200} value={v.facilityManager} onChange={(facilityManager) => set({ facilityManager })} error={errors.facilityManager} />
        </div>
        <PasswordField required value={v.password} onChange={(password) => set({ password })} error={errors.password}
          hint="The customer signs in to the customer portal with the e-mail address and this password. No e-mail is sent." />
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
