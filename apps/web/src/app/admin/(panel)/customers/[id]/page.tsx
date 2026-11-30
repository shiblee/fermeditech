"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { MNT_LABEL, REG_LABEL, TONE } from "@/components/admin/device-labels";
import { NewQuotationDialog } from "@/components/admin/NewQuotationDialog";

interface C {
  id: string; name: string; email: string; phone: string | null; street: string | null; postalCode: string | null; city: string | null; country: string | null; preferredLocale: string; notes: string | null; createdAt: string;
  user: { id: string; emailVerifiedAt: string | null; lastLoginAt: string | null; isActive: boolean; marketingOptIn: boolean; createdAt: string; memberships: { role: string; organization: { id: string; name: string } }[] } | null;
  devices: { id: string; reference: string | null; manufacturerName: string; modelName: string; serialNumber: string; registrationStatus: string; maintenanceStatus: string; nextMaintenanceAt: string | null }[];
  inquiries: { id: string; reference: string; type: string; status: string; subject: string | null; createdAt: string }[];
}

export default function CustomerDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const [c, setC] = useState<C | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [quoting, setQuoting] = useState(false);
  const load = useCallback(async () => {
    const r = await api<C>(`/admin/customers/${id}`);
    setC(r);
    setF({ name: r.name, phone: r.phone ?? "", street: r.street ?? "", postalCode: r.postalCode ?? "", city: r.city ?? "", country: r.country ?? "", preferredLocale: r.preferredLocale, notes: r.notes ?? "" });
  }, [id]);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, [load]);
  if (!c) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={8} />;
  const run = async (fn: () => Promise<unknown>, ok: string) => { setError(""); try { await fn(); toast(ok); await load(); } catch (e) { setError(errorText(e)); } };
  const account = !c.user ? "No portal account" : c.user.emailVerifiedAt ? "Active portal account" : "Invited / unverified";

  return (
    <>
      <div className="page-header">
        <div><p className="small"><a href="/admin/customers">← All customers</a></p><h1>{c.name}</h1><p><a href={`mailto:${c.email}`}>{c.email}</a> · customer since {fmtDate(c.createdAt)}</p></div>
        <div className="btn-row">
          {can("service_requests.create") ? <a className="btn btn-secondary" href="/admin/service/new">New service request</a> : null}
          {can("quotations.create") ? <button className="btn btn-secondary" onClick={() => setQuoting(true)}>New quotation</button> : null}
          {can("quotations.view") ? <a className="btn btn-ghost" href={`/admin/quotations?q=${encodeURIComponent(c.email)}`}>Quotations</a> : null}
        </div>
      </div>
      {quoting ? <NewQuotationDialog open onClose={() => setQuoting(false)} preset={{ customerId: c.id, customerName: c.name }} /> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="split">
        <div>
          <section className="card">
            <div className="card-head"><h2>Devices ({c.devices.length})</h2></div>
            {c.devices.length === 0 ? <p className="muted">No devices.</p> : (
              <table className="data"><thead><tr><th>Device</th><th>Serial</th><th>Registration</th><th>Maintenance</th></tr></thead><tbody>
                {c.devices.map((d) => <tr key={d.id}><td><a href={`/admin/devices/${d.id}`}>{d.manufacturerName} {d.modelName}</a><div className="mono small muted">{d.reference}</div></td><td className="mono">{d.serialNumber}</td><td><span className={`badge badge-${TONE[d.registrationStatus]}`}>{REG_LABEL[d.registrationStatus]}</span></td><td>{d.registrationStatus === "APPROVED" ? <span className={`badge badge-${TONE[d.maintenanceStatus]}`}>{MNT_LABEL[d.maintenanceStatus]}</span> : "—"}</td></tr>)}
              </tbody></table>
            )}
          </section>
          <section className="card">
            <h2>Inquiries ({c.inquiries.length})</h2>
            {c.inquiries.length === 0 ? <p className="muted">No inquiries.</p> : (
              <ul style={{ paddingLeft: 18, margin: 0 }}>{c.inquiries.map((i) => <li key={i.id}><a href={`/admin/inquiries/${i.id}`} className="mono">{i.reference}</a> · {i.subject} <span className="muted small">({i.status.toLowerCase().replace("_", " ")}, {fmtDate(i.createdAt)})</span></li>)}</ul>
            )}
          </section>
          <section className="card">
            <h2>Details</h2>
            <fieldset disabled={!can("customers.edit")} style={{ border: 0, padding: 0, margin: 0 }}>
              <div className="grid grid-2" style={{ gap: "0 20px" }}>
                <TextField label="Name" value={f.name!} onChange={(name) => setF({ ...f, name })} />
                <TextField label="Phone" value={f.phone!} onChange={(phone) => setF({ ...f, phone })} />
                <TextField label="Street" value={f.street!} onChange={(street) => setF({ ...f, street })} />
                <TextField label="Postal code" value={f.postalCode!} onChange={(postalCode) => setF({ ...f, postalCode })} />
                <TextField label="City" value={f.city!} onChange={(city) => setF({ ...f, city })} />
                <TextField label="Country (2 letters)" value={f.country!} onChange={(country) => setF({ ...f, country: country.toUpperCase().slice(0, 2) })} />
                <SelectField label="Language" value={f.preferredLocale!} onChange={(preferredLocale) => setF({ ...f, preferredLocale })} options={[{ value: "nl", label: "Dutch" }, { value: "en", label: "English" }]} />
              </div>
              <TextField label="Internal notes" value={f.notes!} onChange={(notes) => setF({ ...f, notes })} multiline hint="Internal only. Never shown to the customer." />
              <button className="btn btn-primary btn-sm" onClick={() => run(() => api(`/admin/customers/${id}`, { method: "PUT", body: f }), "Saved")}>Save</button>
            </fieldset>
          </section>
        </div>
        <aside>
          <section className="card">
            <h2>Portal account</h2>
            <p><span className={`badge badge-${!c.user ? "neutral" : c.user.emailVerifiedAt ? "success" : "warning"}`}>{account}</span></p>
            {c.user ? <p className="small">Last sign-in: {fmtDate(c.user.lastLoginAt)}<br />Marketing e-mails: {c.user.marketingOptIn ? "yes" : "no"}</p> : null}
            {c.user?.memberships.length ? <p className="small">Organizations: {c.user.memberships.map((m, i) => <span key={m.organization.id}>{i ? ", " : ""}<a href={`/admin/organizations/${m.organization.id}`}>{m.organization.name}</a> ({m.role === "ORG_ADMIN" ? "admin" : "staff"})</span>)}</p> : null}
            {can("customers.edit") && (!c.user || !c.user.emailVerifiedAt) ? (
              <button className="btn btn-secondary btn-sm" onClick={() => run(() => api(`/admin/customers/${id}/portal-invite`, { method: "POST" }), "Invitation sent")}>{c.user ? "Resend portal invitation" : "Invite to the portal"}</button>
            ) : null}
          </section>
        </aside>
      </div>
    </>
  );
}
