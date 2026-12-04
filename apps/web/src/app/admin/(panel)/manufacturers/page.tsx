"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";

interface M { id?: string; name: string; website: string; description: Record<string, string>; productCount?: number; accountCount?: number; notificationEmail?: string; weeklyDigest?: boolean }
interface Account { id: string; email: string; firstName: string; lastName: string; isActive: boolean; activated: boolean; lastLoginAt: string | null; createdAt: string }
interface Access { manufacturer: { id: string; name: string; notificationEmail: string; notifyLocale: string; weeklyDigest: boolean; lastDigestAt: string | null }; items: Account[] }

/** Portal logins (invite only, manufacturers cannot register) and where activity e-mails go. */
function AccessDialog({ m, onClose }: { m: M | null; onClose: () => void }) {
  const can = useCan();
  const toast = useToast();
  const [d, setD] = useState<Access | null>(null);
  const [invite, setInvite] = useState({ email: "", firstName: "", lastName: "", locale: "en" });
  const [settings, setSettings] = useState({ notificationEmail: "", notifyLocale: "en", weeklyDigest: true });
  const [error, setError] = useState("");
  const load = async (id: string) => {
    const r = await api<Access>(`/admin/manufacturers/${id}/accounts`);
    setD(r);
    setSettings({ notificationEmail: r.manufacturer.notificationEmail, notifyLocale: r.manufacturer.notifyLocale, weeklyDigest: r.manufacturer.weeklyDigest });
  };
  useEffect(() => { setD(null); setError(""); if (m?.id) load(m.id).catch((e) => setError(errorText(e))); }, [m?.id]);
  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setError("");
    try { await fn(); toast(msg); if (m?.id) await load(m.id); } catch (e) { setError(errorText(e)); }
  };
  return (
    <Dialog open={Boolean(m)} onClose={onClose} wide title={`Portal access & e-mails · ${m?.name ?? ""}`} footer={<button className="btn btn-secondary" onClick={onClose}>Close</button>}>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!d ? <SkeletonRows /> : (
        <>
          <h3 style={{ marginTop: 0 }}>Activity e-mails</h3>
          <p className="small muted">Every assignment, return, status change and note on this manufacturer&apos;s units is e-mailed to this address and to every active portal account. Customers are shown only as a reference number and city.</p>
          <TextField label="Notification e-mail address" type="email" value={settings.notificationEmail} onChange={(notificationEmail) => setSettings({ ...settings, notificationEmail })} hint="e.g. the manufacturer's service desk. Optional if they have portal accounts." />
          <SelectField label="E-mail language" value={settings.notifyLocale} onChange={(notifyLocale) => setSettings({ ...settings, notifyLocale })} options={[{ value: "en", label: "English" }, { value: "nl", label: "Nederlands" }]} />
          <Checkbox label="Weekly report" checked={settings.weeklyDigest} onChange={(weeklyDigest) => setSettings({ ...settings, weeklyDigest })} hint={`A weekly overview with an AI analysis when AI assistance is on.${d.manufacturer.lastDigestAt ? ` Last sent ${fmtDate(d.manufacturer.lastDigestAt)}.` : ""}`} />
          {can("manufacturers.edit") ? <button className="btn btn-primary btn-sm" onClick={() => run(() => api(`/admin/manufacturers/${d.manufacturer.id}/notifications`, { method: "PUT", body: settings }), "E-mail settings saved")}>Save e-mail settings</button> : null}

          <h3>Portal accounts</h3>
          <p className="small muted">Manufacturers cannot register themselves. Invite a person here; they receive an e-mail to choose a password (valid 7 days) and then see only this manufacturer&apos;s products and units.</p>
          {d.items.length ? (
            <div className="table-wrap">
              <table className="data">
                <thead><tr><th>Name</th><th>E-mail</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
                <tbody>
                  {d.items.map((a) => (
                    <tr key={a.id}>
                      <td>{a.firstName} {a.lastName}</td>
                      <td className="small">{a.email}</td>
                      <td>{!a.isActive ? <span className="badge badge-neutral">Deactivated</span> : a.activated ? <span className="badge badge-success">Active</span> : <span className="badge badge-warning">Invited</span>}</td>
                      <td className="small muted">{a.lastLoginAt ? fmtDate(a.lastLoginAt) : "—"}</td>
                      <td className="btn-row">
                        {can("manufacturers.manage") && !a.activated && a.isActive ? <button className="btn btn-secondary btn-sm" onClick={() => run(() => api(`/admin/manufacturers/${d.manufacturer.id}/accounts/${a.id}/resend`, { method: "POST" }), "Invitation sent again")}>Resend invite</button> : null}
                        {can("manufacturers.manage") ? <button className={`btn btn-sm ${a.isActive ? "btn-danger" : "btn-secondary"}`} onClick={() => run(() => api(`/admin/manufacturers/${d.manufacturer.id}/accounts/${a.id}`, { method: "PUT", body: { isActive: !a.isActive } }), a.isActive ? "Account deactivated" : "Account reactivated")}>{a.isActive ? "Deactivate" : "Reactivate"}</button> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="muted">No portal accounts yet.</p>}
          {can("manufacturers.manage") ? (
            <form className="card" style={{ marginTop: 12 }} onSubmit={(e) => { e.preventDefault(); void run(async () => { await api(`/admin/manufacturers/${d.manufacturer.id}/accounts`, { body: invite }); setInvite({ email: "", firstName: "", lastName: "", locale: "en" }); }, "Invitation sent"); }}>
              <strong>Invite a person</strong>
              <div className="grid grid-2" style={{ marginTop: 8 }}>
                <TextField label="First name" value={invite.firstName} onChange={(firstName) => setInvite({ ...invite, firstName })} required />
                <TextField label="Last name" value={invite.lastName} onChange={(lastName) => setInvite({ ...invite, lastName })} />
                <TextField label="E-mail" type="email" value={invite.email} onChange={(email) => setInvite({ ...invite, email })} required />
                <SelectField label="Language" value={invite.locale} onChange={(locale) => setInvite({ ...invite, locale })} options={[{ value: "en", label: "English" }, { value: "nl", label: "Nederlands" }]} />
              </div>
              <button className="btn btn-primary btn-sm" disabled={!invite.email || !invite.firstName}>Send invitation</button>
            </form>
          ) : null}
        </>
      )}
    </Dialog>
  );
}

export default function ManufacturersPage() {
  const can = useCan();
  const toast = useToast();
  const [items, setItems] = useState<M[] | null>(null);
  const [edit, setEdit] = useState<M | null>(null);
  const [access, setAccess] = useState<M | null>(null);
  const [error, setError] = useState("");
  const load = () => api<{ items: M[] }>("/admin/manufacturers").then((r) => setItems(r.items));
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, []);

  const save = async () => {
    if (!edit) return;
    setError("");
    try {
      const body = { name: edit.name, website: edit.website, description: edit.description };
      if (edit.id) await api(`/admin/manufacturers/${edit.id}`, { method: "PUT", body });
      else await api("/admin/manufacturers", { body });
      toast("Manufacturer saved");
      setEdit(null);
      load();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const remove = async (m: M) => {
    if (!confirm(`Delete ${m.name}?`)) return;
    try { await api(`/admin/manufacturers/${m.id}`, { method: "DELETE" }); load(); } catch (e) { toast(errorText(e), true); }
  };

  return (
    <>
      <div className="page-header">
        <div><h1>Manufacturers</h1><p>Brands of the equipment in the catalogue and the supported-equipment list.</p></div>
        {can("manufacturers.create") ? <button className="btn btn-primary" onClick={() => { setError(""); setEdit({ name: "", website: "", description: {} }); }}>New manufacturer</button> : null}
      </div>
      {!items ? <SkeletonRows /> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Name</th><th>Website</th><th>Products</th><th>Portal &amp; e-mails</th><th /></tr></thead>
            <tbody>
              {items.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.name}</strong></td>
                  <td className="small">{m.website ? <a href={m.website} target="_blank" rel="noopener noreferrer">{m.website}</a> : "—"}</td>
                  <td>{m.productCount}</td>
                  <td className="small">{m.accountCount ? `${m.accountCount} account(s)` : "No accounts"}<div className="muted">{m.notificationEmail || "no notification address"}</div></td>
                  <td className="btn-row">
                    <button className="btn btn-secondary btn-sm" onClick={() => setAccess(m)}>Portal access</button>
                    {can("manufacturers.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setEdit(structuredClone(m)); }}>Edit</button> : null}
                    {can("manufacturers.delete") ? <button className="btn btn-danger btn-sm" disabled={Boolean(m.productCount)} title={m.productCount ? "In use by products" : undefined} onClick={() => remove(m)}>Delete</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? "Edit manufacturer" : "New manufacturer"} footer={<>
        <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={!edit?.name} onClick={save}>Save</button>
      </>}>
        {edit ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <TextField label="Name" value={edit.name} onChange={(name) => setEdit({ ...edit, name })} max={120} required />
            <TextField label="Website" value={edit.website} onChange={(website) => setEdit({ ...edit, website })} hint="https://…" />
            <TextField label="Description (NL)" value={edit.description.nl ?? ""} onChange={(nl) => setEdit({ ...edit, description: { ...edit.description, nl } })} multiline rows={2} max={1000} />
            <TextField label="Description (EN)" value={edit.description.en ?? ""} onChange={(en) => setEdit({ ...edit, description: { ...edit.description, en } })} multiline rows={2} max={1000} />
          </>
        ) : null}
      </Dialog>
      <AccessDialog m={access} onClose={() => { setAccess(null); load(); }} />
    </>
  );
}
