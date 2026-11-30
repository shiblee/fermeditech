"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { MNT_LABEL, ORG_TYPE_LABEL, REG_LABEL, TONE } from "@/components/admin/device-labels";
import { Icon } from "@/components/Icon";

interface O {
  id: string; name: string; type: string; kvkNumber: string | null; vatNumber: string | null; email: string | null; phone: string | null; isActive: boolean;
  locations: { id: string; name: string; street: string; postalCode: string; city: string; country: string }[];
  departments: { id: string; name: string; locationId: string | null }[];
  members: { userId: string; customerId: string | null; email: string; firstName: string; lastName: string; role: string; status: string; lastLoginAt: string | null }[];
  devices: { id: string; reference: string | null; manufacturerName: string; modelName: string; serialNumber: string; registrationStatus: string; maintenanceStatus: string; location: { name: string } | null }[];
}

export default function OrganizationAdmin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const [o, setO] = useState<O | null>(null);
  const [f, setF] = useState({ name: "", type: "OTHER", kvkNumber: "", vatNumber: "", email: "", phone: "", isActive: true });
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<"" | "member" | "location" | "department">("");
  const [member, setMember] = useState({ email: "", firstName: "", lastName: "", role: "ORG_ADMIN", locale: "nl" });
  const [loc, setLoc] = useState({ name: "", street: "", postalCode: "", city: "", country: "NL" });
  const [dep, setDep] = useState({ name: "", locationId: "" });
  const edit = can("organizations.edit");

  const load = useCallback(async () => {
    const r = await api<O>(`/admin/organizations/${id}`);
    setO(r);
    setF({ name: r.name, type: r.type, kvkNumber: r.kvkNumber ?? "", vatNumber: r.vatNumber ?? "", email: r.email ?? "", phone: r.phone ?? "", isActive: r.isActive });
  }, [id]);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, [load]);
  if (!o) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={8} />;
  const run = async (fn: () => Promise<unknown>, ok: string) => { setError(""); try { await fn(); toast(ok); setDialog(""); await load(); } catch (e) { setError(errorText(e)); toast(errorText(e), true); } };

  return (
    <>
      <div className="page-header">
        <div><p className="small"><a href="/admin/organizations">← All organizations</a></p><h1>{o.name}</h1><p>{ORG_TYPE_LABEL[o.type] ?? o.type}{o.kvkNumber ? ` · KvK ${o.kvkNumber}` : ""}</p></div>
        <a className="btn btn-secondary" href={`/admin/devices?q=${encodeURIComponent(o.name)}`}><Icon name="device" />Devices</a>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="split">
        <div>
          <section className="card">
            <div className="card-head"><h2>Portal users</h2>{edit ? <button className="btn btn-primary btn-sm" onClick={() => setDialog("member")}><Icon name="plus" />Add user</button> : null}</div>
            {o.members.length === 0 ? <Alert tone="info">No users yet. Add the organization&apos;s administrator; they can then invite colleagues themselves.</Alert> : (
              <table className="data"><thead><tr><th>Name</th><th>Role</th><th>Status</th><th /></tr></thead><tbody>
                {o.members.map((m) => (
                  <tr key={m.userId}>
                    <td>{m.customerId ? <a href={`/admin/customers/${m.customerId}`}>{m.firstName} {m.lastName}</a> : `${m.firstName} ${m.lastName}`}<div className="small muted">{m.email}</div></td>
                    <td>{edit ? <select aria-label={`Role of ${m.firstName}`} value={m.role} onChange={(e) => run(() => api(`/admin/organizations/${id}/members/${m.userId}`, { method: "PUT", body: { role: e.target.value } }), "Role changed")}><option value="ORG_ADMIN">Administrator</option><option value="ORG_STAFF">Staff</option></select> : m.role}</td>
                    <td><span className={`badge badge-${m.status === "ACTIVE" ? "success" : "info"}`}>{m.status === "ACTIVE" ? "Active" : "Invited"}</span><div className="small muted">{m.lastLoginAt ? `Last sign-in ${fmtDate(m.lastLoginAt)}` : ""}</div></td>
                    <td style={{ textAlign: "right" }}>{edit ? <button className="btn btn-danger btn-sm" onClick={() => { if (confirm(`Remove ${m.firstName} from ${o.name}?`)) void run(() => api(`/admin/organizations/${id}/members/${m.userId}`, { method: "DELETE" }), "Removed"); }}>Remove</button> : null}</td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </section>
          <section className="card">
            <h2>Devices ({o.devices.length})</h2>
            {o.devices.length === 0 ? <p className="muted">No devices registered.</p> : (
              <table className="data"><thead><tr><th>Device</th><th>Location</th><th>Registration</th><th>Maintenance</th></tr></thead><tbody>
                {o.devices.map((d) => <tr key={d.id}><td><a href={`/admin/devices/${d.id}`}>{d.manufacturerName} {d.modelName}</a><div className="mono small muted">SN {d.serialNumber}</div></td><td className="small">{d.location?.name ?? "—"}</td><td><span className={`badge badge-${TONE[d.registrationStatus]}`}>{REG_LABEL[d.registrationStatus]}</span></td><td>{d.registrationStatus === "APPROVED" ? <span className={`badge badge-${TONE[d.maintenanceStatus]}`}>{MNT_LABEL[d.maintenanceStatus]}</span> : "—"}</td></tr>)}
              </tbody></table>
            )}
          </section>
          <div className="grid grid-2" style={{ marginTop: 16 }}>
            <section className="card" style={{ margin: 0 }}>
              <div className="card-head"><h2>Locations</h2>{edit ? <button className="btn btn-secondary btn-sm" onClick={() => setDialog("location")}>Add</button> : null}</div>
              {o.locations.length === 0 ? <p className="muted">None.</p> : <ul style={{ paddingLeft: 18, margin: 0 }}>{o.locations.map((l) => <li key={l.id}><strong>{l.name}</strong> <span className="small muted">{l.street}, {l.postalCode} {l.city}</span> {edit ? <button className="btn btn-ghost btn-sm" aria-label={`Delete ${l.name}`} onClick={() => run(() => api(`/admin/organizations/${id}/locations/${l.id}`, { method: "DELETE" }), "Deleted")}>×</button> : null}</li>)}</ul>}
            </section>
            <section className="card" style={{ margin: 0 }}>
              <div className="card-head"><h2>Departments</h2>{edit ? <button className="btn btn-secondary btn-sm" onClick={() => setDialog("department")}>Add</button> : null}</div>
              {o.departments.length === 0 ? <p className="muted">None.</p> : <ul style={{ paddingLeft: 18, margin: 0 }}>{o.departments.map((d) => <li key={d.id}>{d.name} <span className="small muted">{o.locations.find((l) => l.id === d.locationId)?.name ?? ""}</span> {edit ? <button className="btn btn-ghost btn-sm" aria-label={`Delete ${d.name}`} onClick={() => run(() => api(`/admin/organizations/${id}/departments/${d.id}`, { method: "DELETE" }), "Deleted")}>×</button> : null}</li>)}</ul>}
            </section>
          </div>
        </div>
        <aside>
          <section className="card">
            <h2>Details</h2>
            <fieldset disabled={!edit} style={{ border: 0, padding: 0, margin: 0 }}>
              <TextField label="Name" value={f.name} onChange={(name) => setF({ ...f, name })} />
              <SelectField label="Type" value={f.type} onChange={(type) => setF({ ...f, type })} options={Object.entries(ORG_TYPE_LABEL).map(([value, label]) => ({ value, label }))} />
              <TextField label="KvK number" value={f.kvkNumber} onChange={(kvkNumber) => setF({ ...f, kvkNumber })} />
              <TextField label="VAT number" value={f.vatNumber} onChange={(vatNumber) => setF({ ...f, vatNumber })} />
              <TextField label="E-mail" type="email" value={f.email} onChange={(email) => setF({ ...f, email })} />
              <TextField label="Phone" value={f.phone} onChange={(phone) => setF({ ...f, phone })} />
              <Checkbox label="Active (inactive organizations lose portal access to shared devices)" checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} />
              <button className="btn btn-primary btn-sm" onClick={() => run(() => api(`/admin/organizations/${id}`, { method: "PUT", body: f }), "Saved")}>Save</button>
            </fieldset>
          </section>
        </aside>
      </div>

      <Dialog open={dialog === "member"} onClose={() => setDialog("")} title="Add portal user"
        footer={<><button className="btn btn-secondary" onClick={() => setDialog("")}>Cancel</button><button className="btn btn-primary" disabled={!member.email || !member.firstName || !member.lastName} onClick={() => run(() => api(`/admin/organizations/${id}/members`, { body: member }), "User added")}>Add</button></>}>
        <p className="small muted">New addresses receive an invitation e-mail to choose a password. Existing customer accounts are added directly.</p>
        <TextField label="E-mail" type="email" value={member.email} onChange={(email) => setMember({ ...member, email })} required />
        <div className="grid grid-2" style={{ gap: "0 16px" }}>
          <TextField label="First name" value={member.firstName} onChange={(firstName) => setMember({ ...member, firstName })} required />
          <TextField label="Last name" value={member.lastName} onChange={(lastName) => setMember({ ...member, lastName })} required />
          <SelectField label="Role" value={member.role} onChange={(role) => setMember({ ...member, role })} options={[{ value: "ORG_ADMIN", label: "Administrator" }, { value: "ORG_STAFF", label: "Staff" }]} />
          <SelectField label="E-mail language" value={member.locale} onChange={(locale) => setMember({ ...member, locale })} options={[{ value: "nl", label: "Dutch" }, { value: "en", label: "English" }]} />
        </div>
      </Dialog>
      <Dialog open={dialog === "location"} onClose={() => setDialog("")} title="Add location"
        footer={<><button className="btn btn-secondary" onClick={() => setDialog("")}>Cancel</button><button className="btn btn-primary" disabled={!loc.name || !loc.street || !loc.postalCode || !loc.city} onClick={() => run(() => api(`/admin/organizations/${id}/locations`, { body: loc }), "Location added")}>Add</button></>}>
        <TextField label="Name" value={loc.name} onChange={(name) => setLoc({ ...loc, name })} required />
        <TextField label="Street and number" value={loc.street} onChange={(street) => setLoc({ ...loc, street })} required />
        <div className="grid grid-3" style={{ gap: "0 16px" }}>
          <TextField label="Postal code" value={loc.postalCode} onChange={(postalCode) => setLoc({ ...loc, postalCode })} required />
          <TextField label="City" value={loc.city} onChange={(city) => setLoc({ ...loc, city })} required />
          <TextField label="Country" value={loc.country} onChange={(country) => setLoc({ ...loc, country: country.toUpperCase().slice(0, 2) })} />
        </div>
      </Dialog>
      <Dialog open={dialog === "department"} onClose={() => setDialog("")} title="Add department"
        footer={<><button className="btn btn-secondary" onClick={() => setDialog("")}>Cancel</button><button className="btn btn-primary" disabled={!dep.name} onClick={() => run(() => api(`/admin/organizations/${id}/departments`, { body: { name: dep.name, locationId: dep.locationId || null } }), "Department added")}>Add</button></>}>
        <TextField label="Name" value={dep.name} onChange={(name) => setDep({ ...dep, name })} required />
        <SelectField label="Location" value={dep.locationId} onChange={(locationId) => setDep({ ...dep, locationId })} options={[{ value: "", label: "Any location" }, ...o.locations.map((l) => ({ value: l.id, label: l.name }))]} />
      </Dialog>
    </>
  );
}
