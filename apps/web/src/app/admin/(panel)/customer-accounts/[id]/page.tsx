"use client";
// Customers → one person: their details, whether they can sign in, and the "create your password" e-mail again.
// Their repair jobs are under Jobs (filtered to this customer).
import { use, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Checkbox, fmtDate, SkeletonRows, TextField, useConfirm, useToast } from "@/components/admin/ui";
import { fieldErrorsOf } from "@/components/admin/CustomerPortalAdmin";

interface Job { id: string; orderNumber: string; status: string; invoiceStatus: string; pickupDate: string | null; deliveryDate: string | null; contactName: string; itemCount: number; hasWorkOrder: boolean; hasInvoice: boolean }
interface Profile { address: string; postalCode: string; city: string; contactPerson: string; facilityManager: string }
interface Account extends Profile { id: string; name: string; email: string; phone: string; canSignIn: boolean; jobs: number; createdAt: string; repairs: Job[] }

export default function PersonalAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const confirm = useConfirm();
  const [a, setA] = useState<Account | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", canSignIn: true, address: "", postalCode: "", city: "", contactPerson: "", facilityManager: "" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api<Account>(`/admin/customer-accounts/${id}`)
    .then((r) => { setA(r); setForm({ name: r.name, phone: r.phone, canSignIn: r.canSignIn, address: r.address, postalCode: r.postalCode, city: r.city, contactPerson: r.contactPerson, facilityManager: r.facilityManager }); })
    .catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <><p><a href="/admin/customers">← Customers</a></p><Alert tone="danger">{error}</Alert></>;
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
      <p style={{ margin: "0 0 8px" }}><a href="/admin/customers">← Customers</a></p>
      <div className="page-header">
        <div>
          <h1>{a.name} {a.canSignIn ? null : <span className="badge badge-neutral">Blocked</span>}</h1>
          <p className="muted" style={{ margin: 0 }}>Customer since {fmtDate(a.createdAt)}</p>
        </div>
        <div className="btn-row">
          <a className="btn btn-secondary" href={`/admin/jobs?customer=person:${id}`}>View repair jobs ({a.repairs.length})</a>
          <a className="btn btn-primary" href={`/admin/jobs/new?customer=person:${id}`}>New repair job</a>
        </div>
      </div>

      <section className="card" style={{ maxWidth: 720 }}>
        <h2 style={{ marginTop: 0 }}>Customer details</h2>
        <div className="grid grid-2">
          <TextField label="Name" required value={form.name} onChange={(name) => setForm({ ...form, name })} error={errs.name} />
          <TextField label="Phone" type="tel" value={form.phone} onChange={(phone) => setForm({ ...form, phone })} error={errs.phone} />
        </div>
        <div className="field" style={{ marginTop: 16 }}>
          <span className="label">E-mail (signs in with)</span>
          <span style={{ overflowWrap: "anywhere" }}>{a.email}</span>
          <span className="hint">The e-mail address cannot be changed here.</span>
        </div>
        <h3 style={{ fontSize: "1rem", margin: "20px 0 8px" }}>Address and contacts</h3>
        <TextField label="Address" max={200} value={form.address} onChange={(address) => setForm({ ...form, address })} error={errs.address} />
        <div className="grid grid-2">
          <TextField label="Postal code" max={20} value={form.postalCode} onChange={(postalCode) => setForm({ ...form, postalCode })} error={errs.postalCode} />
          <TextField label="City" max={100} value={form.city} onChange={(city) => setForm({ ...form, city })} error={errs.city} />
          <TextField label="Contact person" max={200} value={form.contactPerson} onChange={(contactPerson) => setForm({ ...form, contactPerson })} error={errs.contactPerson} />
          <TextField label="Facility manager" max={200} value={form.facilityManager} onChange={(facilityManager) => setForm({ ...form, facilityManager })} error={errs.facilityManager} />
        </div>
        <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--color-border)" }}>
          <Checkbox label="Can sign in to the customer portal" checked={form.canSignIn} onChange={(canSignIn) => setForm({ ...form, canSignIn })}
            hint="Untick to block the customer; they are signed out at once." />
        </div>
        <div className="btn-row" style={{ marginTop: 16, justifyContent: "space-between" }}>
          <button className="btn btn-secondary" disabled={busy || !a.canSignIn} onClick={resend}>Resend password e-mail</button>
          <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save changes"}</button>
        </div>
      </section>
    </>
  );
}
