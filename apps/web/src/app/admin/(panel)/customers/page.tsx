"use client";
// Customer portal (admin): access requests from the website, and the organisations that follow their repairs at
// /customer, e.g. a care organisation with several branches. Each opens its repairs, branches and sign-in accounts.
import { useEffect, useState } from "react";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { Alert, Checkbox, Dialog, Empty, fmtDate, SelectField, SkeletonRows, TextField, useConfirm, useToast } from "@/components/admin/ui";
import { fieldErrorsOf } from "@/components/admin/CustomerPortalAdmin";

interface Row { id: string; name: string; isActive: boolean; email: string; phone: string; locations: number; users: number; jobs: number; openInvoices: number }
interface AccessRequest {
  id: string; organization: string; branch: string; name: string; email: string; phone: string; message: string; locale: string; status: string;
  createdAt: string; handledAt: string | null; handledBy: string | null; customer: { id: string; name: string } | null; match: string | null; emailInUse: boolean;
}
interface Approve { req: AccessRequest; organizationId: string; locationId: string; locale: string; sendInvite: boolean }
const NEW = "__new__";

/** Requests for access sent from the website (/nl/klant/toegang-aanvragen): approve into a customer, or reject. */
function AccessRequests({ customers, onChanged }: { customers: Row[]; onChanged: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState<{ pending: AccessRequest[]; handled: AccessRequest[] } | null>(null);
  const [showHandled, setShowHandled] = useState(false);
  const [approve, setApprove] = useState<Approve | null>(null);
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const load = () => api<{ pending: AccessRequest[]; handled: AccessRequest[] }>("/admin/customer-access-requests").then(setData).catch((e) => toast(errorText(e), true));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    setBranches([]);
    if (approve?.organizationId && approve.organizationId !== NEW) {
      api<{ locations: { id: string; name: string }[] }>(`/admin/customers/${approve.organizationId}`).then((c) => setBranches(c.locations)).catch(() => {});
    }
  }, [approve?.organizationId]);

  const open = (req: AccessRequest) => { setErrs({}); setApprove({ req, organizationId: req.match ?? (customers.length ? "" : NEW), locationId: "", locale: req.locale, sendInvite: true }); };
  const doApprove = async () => {
    if (!approve) return;
    setBusy(true); setErrs({});
    try {
      const isNew = approve.organizationId === NEW;
      await api(`/admin/customer-access-requests/${approve.req.id}/approve`, { body: {
        newOrganization: isNew, organizationId: isNew ? null : approve.organizationId, locationId: approve.locationId || null, locale: approve.locale, sendInvite: approve.sendInvite,
      } });
      toast(approve.sendInvite ? `Account made for ${approve.req.name}; invitation sent` : `Account made for ${approve.req.name}`);
      setApprove(null); load(); onChanged();
    } catch (e) { const f = fieldErrorsOf(e); if (f) setErrs(f); else toast(errorText(e), true); } finally { setBusy(false); }
  };
  const act = async (req: AccessRequest, kind: "reject" | "delete") => {
    const ok = await confirm(kind === "reject"
      ? { title: `Reject the request of ${req.name}?`, message: <>No account is made. The person is not e-mailed; contact them yourself if needed ({req.email}).</>, confirmLabel: "Reject", tone: "danger" }
      : { title: "Delete this request?", message: "The request and its personal data are removed (for example spam).", confirmLabel: "Delete", tone: "danger" });
    if (!ok) return;
    try {
      await api(kind === "reject" ? `/admin/customer-access-requests/${req.id}/reject` : `/admin/customer-access-requests/${req.id}`, kind === "reject" ? { method: "POST" } : { method: "DELETE" });
      toast(kind === "reject" ? "Request rejected" : "Request deleted"); load();
    } catch (e) { toast(errorText(e), true); }
  };

  if (!data) return null;
  const rows = showHandled ? data.handled : data.pending;

  return (
    <section className="card" style={{ marginBottom: 16 }}>
      <div className="page-header" style={{ marginBottom: 8 }}>
        <h2 style={{ margin: 0, fontSize: "1.125rem" }}>Access requests {data.pending.length ? <span className="badge badge-warning">{data.pending.length} new</span> : null}</h2>
        {data.handled.length ? <button className="btn btn-ghost btn-sm" onClick={() => setShowHandled((v) => !v)}>{showHandled ? "Show new requests" : "Show handled requests"}</button> : null}
      </div>
      {!rows.length ? <p className="muted small" style={{ margin: 0 }}>{showHandled ? "No handled requests yet." : <>No new requests. Customers ask for access on the website at <a href="/nl/klant/toegang-aanvragen" target="_blank" rel="noreferrer">/nl/klant/toegang-aanvragen</a> (also linked from the customer login page).</>}</p> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Received</th><th>Organisation</th><th>Person</th><th>Comments</th><th>{showHandled ? "Result" : ""}</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="small">{fmtDate(r.createdAt)}</td>
                  <td><strong>{r.organization}</strong>{r.branch ? <div className="small muted">Branch: {r.branch}</div> : null}</td>
                  <td>{r.name}<div className="small muted">{r.email}{r.phone ? ` · ${r.phone}` : ""} · {r.locale.toUpperCase()}</div>
                    {r.emailInUse ? <span className="badge badge-warning">E-mail already has an account</span> : null}</td>
                  <td className="small" style={{ maxWidth: 280, whiteSpace: "pre-line" }}>{r.message || <span className="muted">—</span>}</td>
                  <td>
                    {showHandled ? (
                      <span className="small">{r.status === "APPROVED" ? <span className="badge badge-success">Approved</span> : <span className="badge badge-neutral">Rejected</span>}
                        {r.customer ? <> → <a href={`/admin/customers/${r.customer.id}#accounts`}>{r.customer.name}</a></> : null}
                        <div className="muted">{r.handledBy ?? ""} {fmtDate(r.handledAt)}</div></span>
                    ) : (
                      <div className="btn-row" style={{ flexWrap: "nowrap" }}>
                        <button className="btn btn-primary btn-sm" disabled={r.emailInUse} onClick={() => open(r)}>Approve…</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => act(r, "reject")}>Reject</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => act(r, "delete")}>Delete</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={Boolean(approve)} onClose={() => setApprove(null)} title={approve ? `Approve ${approve.req.name}` : ""} wide footer={<>
        <button className="btn btn-secondary" onClick={() => setApprove(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || !approve?.organizationId} onClick={doApprove}>{busy ? "Saving…" : "Approve and make the account"}</button>
      </>}>
        {approve ? (
          <>
            <p style={{ marginTop: 0 }}><strong>{approve.req.name}</strong> ({approve.req.email}) asks for access for <strong>{approve.req.organization}</strong>{approve.req.branch ? <>, branch <strong>{approve.req.branch}</strong></> : null}.</p>
            {errs.email ? <Alert tone="danger">{errs.email}</Alert> : null}
            <div className="grid grid-2">
              <SelectField label="Customer" keepOrder value={approve.organizationId} onChange={(organizationId) => setApprove({ ...approve, organizationId, locationId: "" })} options={[
                { value: "", label: "Choose a customer…" },
                ...customers.map((c) => ({ value: c.id, label: c.name })),
                { value: NEW, label: `New customer: ${approve.req.organization}` },
              ]} />
              <SelectField label="Sees" keepOrder value={approve.locationId} disabled={approve.organizationId === NEW || !branches.length} onChange={(locationId) => setApprove({ ...approve, locationId })}
                options={[{ value: "", label: "All branches" }, ...branches.map((b) => ({ value: b.id, label: `Only ${b.name}` }))]} />
              <SelectField label="Language of e-mails" keepOrder value={approve.locale} onChange={(locale) => setApprove({ ...approve, locale })} options={[{ value: "nl", label: "Dutch" }, { value: "en", label: "English" }]} />
            </div>
            {errs.organizationId ? <p className="small" style={{ color: "var(--color-danger)" }}>{errs.organizationId}</p> : null}
            {errs.locationId ? <p className="small" style={{ color: "var(--color-danger)" }}>{errs.locationId}</p> : null}
            {approve.organizationId === NEW ? <p className="small muted">A new customer is created with this name. Add its branches afterwards on the customer's page.</p> : null}
            <Checkbox label="E-mail the invitation (sign-in address and how to set the password)" checked={approve.sendInvite} onChange={(sendInvite) => setApprove({ ...approve, sendInvite })} />
          </>
        ) : null}
      </Dialog>
    </section>
  );
}

export default function CustomersPage() {
  const toast = useToast();
  const [items, setItems] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<{ name: string; email: string; phone: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const load = () => api<{ items: Row[] }>("/admin/customers").then((r) => setItems(r.items)).catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, []);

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
      {items ? <AccessRequests customers={items} onChanged={load} /> : null}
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
