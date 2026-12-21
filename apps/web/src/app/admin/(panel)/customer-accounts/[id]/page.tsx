"use client";
// Customers → one person: their details and the password they sign in to the customer portal with.
// Their repair jobs are under Jobs (filtered to this customer).
import { use, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, fmtDate, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { fieldErrorsOf, makePassword, PASSWORD_MIN } from "@/components/admin/CustomerPortalAdmin";

interface Job { id: string; orderNumber: string; status: string; invoiceStatus: string; pickupDate: string | null; deliveryDate: string | null; contactName: string; itemCount: number; hasWorkOrder: boolean; hasInvoice: boolean }
interface Profile { address: string; postalCode: string; city: string; contactPerson: string; facilityManager: string }
interface Account extends Profile { id: string; name: string; email: string; phone: string; password: string; jobs: number; createdAt: string; repairs: Job[] }

export default function PersonalAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const [a, setA] = useState<Account | null>(null);
  const [form, setForm] = useState({ name: "", phone: "", password: "", address: "", postalCode: "", city: "", contactPerson: "", facilityManager: "" });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api<Account>(`/admin/customer-accounts/${id}`)
    .then((r) => { setA(r); setForm({ name: r.name, phone: r.phone, password: r.password, address: r.address, postalCode: r.postalCode, city: r.city, contactPerson: r.contactPerson, facilityManager: r.facilityManager }); })
    .catch((e) => setError(errorText(e)));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <><p><a href="/admin/customers">← Customers</a></p><Alert tone="danger">{error}</Alert></>;
  if (!a) return <SkeletonRows rows={8} />;

  const save = async () => {
    if (form.password && form.password.length < PASSWORD_MIN) { setErrs({ password: `Use at least ${PASSWORD_MIN} characters.` }); return; }
    setBusy(true); setErrs({});
    try {
      await api(`/admin/customer-accounts/${id}`, { method: "PUT", body: form });
      toast("Customer saved"); await load();
    } catch (e) {
      const fe = fieldErrorsOf(e);
      if (fe) setErrs(fe); else toast(errorText(e), true);
    } finally { setBusy(false); }
  };

  return (
    <>
      <p style={{ margin: "0 0 8px" }}><a href="/admin/customers">← Customers</a></p>
      <div className="page-header">
        <div>
          <h1>{a.name}</h1>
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
        <h3 style={{ fontSize: "1rem", margin: "20px 0 8px" }}>Customer portal sign-in</h3>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
          <div style={{ flex: 1 }}>
            <TextField label="Password" value={form.password} onChange={(password) => setForm({ ...form, password })} error={errs.password}
              hint={a.password ? `The customer signs in with ${a.email} and this password.` : `No password set yet. Enter one (at least ${PASSWORD_MIN} characters) and save.`} />
          </div>
          <button type="button" className="btn btn-secondary" style={{ marginBottom: 22 }} onClick={() => setForm({ ...form, password: makePassword() })}>Generate</button>
        </div>
        <div className="btn-row" style={{ marginTop: 16, justifyContent: "flex-end" }}>
          <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? "Saving…" : "Save changes"}</button>
        </div>
      </section>
    </>
  );
}
