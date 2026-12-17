"use client";
// Customer portal (admin): the organisations that follow their repairs at
// /customer, e.g. a care organisation with several branches. Each opens its repairs, branches and sign-in accounts.
import { useEffect, useState } from "react";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { Alert, Dialog, Empty, SkeletonRows, TextField, useToast } from "@/components/admin/ui";

interface Row { id: string; name: string; isActive: boolean; email: string; phone: string; locations: number; users: number; jobs: number; openInvoices: number }

export default function CustomersPage() {
  const toast = useToast();
  const [items, setItems] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<{ name: string; email: string; phone: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const load = () => api<{ items: Row[] }>("/admin/customers").then((r) => setItems(r.items)).catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, []);
  const [newRequests, setNewRequests] = useState(0);
  useEffect(() => { api<{ counts: Record<string, number> }>("/admin/customer-access-requests?status=PENDING").then((r) => setNewRequests(r.counts.PENDING ?? 0)).catch(() => {}); }, []);

  const create = async () => {
    if (!edit) return;
    setBusy(true); setFieldErrors({});
    try {
      const r = await api<{ id: string }>("/admin/customers", { body: edit });
      toast("Customer created");
      location.href = `/admin/customers/${r.id}`;
    } catch (e) {
      const details = e instanceof ApiError ? (e.details as { path: string; message: string }[] | undefined) : undefined;
      if (details?.length) setFieldErrors(Object.fromEntries(details.map((d) => [d.path, d.message])));
      else toast(errorText(e), true);
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Customer portal</h1>
          <p className="muted" style={{ margin: 0 }}>Customers sign in at <a href="/nl/klant/inloggen" target="_blank" rel="noreferrer">/nl/klant/inloggen</a> and follow the repairs of their equipment per branch.</p>
        </div>
        <button className="btn btn-primary" onClick={() => { setFieldErrors({}); setEdit({ name: "", email: "", phone: "" }); }}>New customer</button>
      </div>
      {newRequests ? <Alert tone="info"><a href="/admin/customer-requests"><strong>{newRequests} new customer {newRequests === 1 ? "request" : "requests"}</strong></a> for portal access are waiting for approval.</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : !items ? <SkeletonRows /> : !items.length ? (
        <Empty icon="users" title="No customers yet">Create a customer, add its branches and a sign-in account, then add repair jobs.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Customer</th><th>Branches</th><th>Accounts</th><th>Repair jobs</th><th>Open invoices</th><th>Status</th><th /></tr></thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td><a href={`/admin/customers/${c.id}`}><strong>{c.name}</strong></a>{c.email || c.phone ? <div className="small muted">{[c.email, c.phone].filter(Boolean).join(" · ")}</div> : null}</td>
                  <td>{c.locations}</td>
                  <td>{c.users}</td>
                  <td>{c.jobs}</td>
                  <td>{c.openInvoices ? <span className="badge badge-warning">{c.openInvoices}</span> : 0}</td>
                  <td>{c.isActive ? <span className="badge badge-success">Active</span> : <span className="badge badge-neutral">Blocked</span>}</td>
                  <td><a className="btn btn-secondary btn-sm" href={`/admin/customers/${c.id}`}>Open</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title="New customer" footer={<>
        <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={!edit?.name.trim() || busy} onClick={create}>{busy ? "Saving…" : "Create"}</button>
      </>}>
        {edit ? (
          <>
            <TextField label="Organisation name" value={edit.name} onChange={(name) => setEdit({ ...edit, name })} required max={200} error={fieldErrors.name} />
            <div className="grid grid-2">
              <TextField label="General e-mail" type="email" value={edit.email} onChange={(email) => setEdit({ ...edit, email })} error={fieldErrors.email} />
              <TextField label="General phone" value={edit.phone} onChange={(phone) => setEdit({ ...edit, phone })} error={fieldErrors.phone} />
            </div>
          </>
        ) : null}
      </Dialog>
    </>
  );
}
