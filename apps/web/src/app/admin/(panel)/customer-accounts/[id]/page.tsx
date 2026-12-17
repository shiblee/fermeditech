"use client";
// Personal accounts → one person: details, whether they can sign in, the "create your password" e-mail again,
// and their repair jobs (no customer, no branch).
import { use, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Checkbox, Empty, fmtDate, SkeletonRows, TextField, useConfirm, useToast } from "@/components/admin/ui";
import { fieldErrorsOf, fmtDay, INVOICE_STATUSES, INVOICE_TONE, JOB_STATUSES, label, STATUS_TONE } from "@/components/admin/CustomerPortalAdmin";

interface Job { id: string; orderNumber: string; status: string; invoiceStatus: string; pickupDate: string | null; deliveryDate: string | null; contactName: string; itemCount: number; hasWorkOrder: boolean; hasInvoice: boolean }
interface Account { id: string; name: string; email: string; phone: string; canSignIn: boolean; jobs: number; createdAt: string; repairs: Job[] }

export default function PersonalAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const confirm = useConfirm();
  const [a, setA] = useState<Account | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", canSignIn: true });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api<Account>(`/admin/customer-accounts/${id}`)
    .then((r) => { setA(r); setForm({ name: r.name, phone: r.phone, canSignIn: r.canSignIn }); })
    .catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <><p><a href="/admin/customer-accounts">← Personal accounts</a></p><Alert tone="danger">{error}</Alert></>;
  if (!a) return <SkeletonRows rows={8} />;

  const save = async () => {
    if (a.canSignIn && !form.canSignIn && !(await confirm({ title: `Block ${a.name}?`, message: "They are signed out and can no longer sign in to the customer portal.", confirmLabel: "Block", tone: "danger" }))) return;
    setBusy(true); setErrs({});
    try {
      await api(`/admin/customer-accounts/${id}`, { method: "PUT", body: form });
      toast("Account saved"); await load();
    } catch (e) {
      const fe = fieldErrorsOf(e);
      if (fe) setErrs(fe); else toast(errorText(e), true);
    } finally { setBusy(false); }
  };
  const resend = async () => {
    if (!(await confirm({ title: "Send the password e-mail again?", message: <>{a.email} gets the e-mail with the button to create a password.</>, confirmLabel: "Send" }))) return;
    setBusy(true);
    try { await api(`/admin/customer-accounts/${id}/invite`, { method: "POST" }); toast(`E-mail sent to ${a.email}`); } catch (e) { toast(errorText(e), true); } finally { setBusy(false); }
  };

  return (
    <>
      <p style={{ margin: "0 0 8px" }}><a href="/admin/customer-accounts">← Personal accounts</a></p>
      <div className="page-header">
        <div>
          <h1>{a.name}</h1>
          <p className="muted" style={{ margin: 0 }}>{a.email}{a.phone ? ` · ${a.phone}` : ""} · since {fmtDate(a.createdAt)}</p>
        </div>
        <a className="btn btn-primary" href={`/admin/customer-accounts/${id}/jobs/new`}>New repair job</a>
      </div>

      <div className="split">
        <section className="card">
          <h2 style={{ marginTop: 0 }}>Repair jobs ({a.repairs.length})</h2>
          {!a.repairs.length ? <Empty icon="wrench" title="No repair jobs yet">Add the first one with “New repair job”. {a.name} sees it after signing in.</Empty> : (
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Order number</th><th>Pickup</th><th>Delivery</th><th>Devices</th><th>Status</th><th>Invoice</th><th>Documents</th><th /></tr></thead>
                <tbody>
                  {a.repairs.map((j) => (
                    <tr key={j.id}>
                      <td><a href={`/admin/customer-accounts/${id}/jobs/${j.id}`}><strong>{j.orderNumber || "—"}</strong></a></td>
                      <td>{fmtDay(j.pickupDate)}</td>
                      <td>{fmtDay(j.deliveryDate)}</td>
                      <td>{j.itemCount}</td>
                      <td><span className={`badge ${STATUS_TONE[j.status]}`}>{label(JOB_STATUSES, j.status)}</span></td>
                      <td><span className={`badge ${INVOICE_TONE[j.invoiceStatus]}`}>{label(INVOICE_STATUSES, j.invoiceStatus)}</span></td>
                      <td className="small">{[j.hasWorkOrder && "Work order", j.hasInvoice && "Invoice"].filter(Boolean).join(", ") || <span className="muted">—</span>}</td>
                      <td><a className="btn btn-secondary btn-sm" href={`/admin/customer-accounts/${id}/jobs/${j.id}`}>Edit</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <aside className="card">
          <h2 style={{ marginTop: 0 }}>Account</h2>
          <TextField label="Name" required value={form.name} onChange={(name) => setForm({ ...form, name })} error={errs.name} />
          <div className="field">
            <span style={{ display: "block", fontWeight: 600, marginBottom: 6 }}>E-mail (sign-in)</span>
            <span style={{ overflowWrap: "anywhere" }}>{a.email}</span>
          </div>
          <TextField label="Phone" value={form.phone} onChange={(phone) => setForm({ ...form, phone })} error={errs.phone} />
          <Checkbox label="Can sign in" checked={form.canSignIn} onChange={(canSignIn) => setForm({ ...form, canSignIn })}
            hint="Untick to block the account; the person is signed out." />
          <div className="btn-row" style={{ marginTop: 12 }}>
            <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save"}</button>
            <button className="btn btn-secondary" disabled={busy || !a.canSignIn} onClick={resend}>Resend password e-mail</button>
          </div>
        </aside>
      </div>
    </>
  );
}
