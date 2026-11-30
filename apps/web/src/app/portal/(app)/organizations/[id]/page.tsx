"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { fmtDay, useT } from "@/lib/portal-i18n";
import { Icon } from "@/components/Icon";
import { Alert, Dialog, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { usePortal } from "@/components/portal/PortalShell";

interface Org {
  id: string; name: string; type: string; isAdmin: boolean;
  locations: { id: string; name: string; street: string; postalCode: string; city: string; country: string; devices: number }[];
  departments: { id: string; name: string; locationId: string | null; devices: number }[];
  members: { userId: string; firstName: string; lastName: string; role: string; email?: string; status?: string; lastLoginAt?: string | null; isYou: boolean }[];
}

export default function OrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const toast = useToast();
  const { refresh } = usePortal();
  const [o, setO] = useState<Org | null>(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<"" | "invite" | "location" | "department">("");
  const [invite, setInvite] = useState({ email: "", firstName: "", lastName: "", role: "ORG_STAFF", locale: "nl" });
  const [loc, setLoc] = useState({ name: "", street: "", postalCode: "", city: "", country: "NL" });
  const [dep, setDep] = useState({ name: "", locationId: "" });
  const [formError, setFormError] = useState("");

  const load = useCallback(() => api<Org>(`/portal/organizations/${id}`).then(setO).catch((e) => setError(errorText(e))), [id]);
  useEffect(() => { void load(); }, [load]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!o) return <SkeletonRows rows={8} />;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setFormError("");
    try { await fn(); toast(ok); setDialog(""); await load(); } catch (e) { setFormError(errorText(e)); toast(errorText(e), true); }
  };
  const remove = (userId: string, isYou: boolean) => {
    if (!confirm(t("org.confirmRemove"))) return;
    void run(async () => {
      await api(`/portal/organizations/${id}/members/${userId}`, { method: "DELETE" });
      if (isYou) { await refresh(); location.href = "/portal"; }
    }, t("common.saved"));
  };

  return (
    <>
      <div className="page-header">
        <div className="device-head"><span className="ico"><Icon name="building" /></span><div><h1 style={{ marginBottom: 4 }}>{o.name}</h1><p>{t("org.title")}</p></div></div>
        <a className="btn btn-secondary" href={`/portal/devices?organizationId=${id}`}><Icon name="device" />{t("nav.devices")}</a>
      </div>
      {!o.isAdmin ? <Alert tone="info">{t("org.staffNotice")}</Alert> : null}

      <section className="card">
        <div className="card-head"><h2>{t("org.members")}</h2>{o.isAdmin ? <button className="btn btn-primary btn-sm" onClick={() => setDialog("invite")}><Icon name="plus" />{t("org.invite")}</button> : null}</div>
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>{t("org.name")}</th>{o.isAdmin ? <th>{t("auth.email")}</th> : null}<th>{t("org.role")}</th>{o.isAdmin ? <th>{t("devices.col.status")}</th> : null}<th><span className="visually-hidden">{t("common.edit")}</span></th></tr></thead>
            <tbody>
              {o.members.map((m) => (
                <tr key={m.userId}>
                  <td><strong>{m.firstName} {m.lastName}</strong> {m.isYou ? <span className="muted">{t("org.you")}</span> : null}</td>
                  {o.isAdmin ? <td className="small">{m.email}</td> : null}
                  <td>
                    {o.isAdmin && !m.isYou ? (
                      <select aria-label={`${t("org.role")} ${m.firstName}`} value={m.role} onChange={(e) => run(() => api(`/portal/organizations/${id}/members/${m.userId}`, { method: "PUT", body: { role: e.target.value } }), t("common.saved"))}>
                        {["ORG_ADMIN", "ORG_STAFF"].map((r) => <option key={r} value={r}>{t(`org.role.${r}` as never)}</option>)}
                      </select>
                    ) : t(`org.role.${m.role}` as never)}
                  </td>
                  {o.isAdmin ? <td><span className={`badge badge-${m.status === "ACTIVE" ? "success" : "info"}`}>{t(`org.status.${m.status}` as never)}</span>{m.lastLoginAt ? <div className="muted small">{fmtDay(m.lastLoginAt, t.lang)}</div> : null}</td> : null}
                  <td style={{ textAlign: "right" }}>
                    {m.isYou ? <button className="btn btn-ghost btn-sm" onClick={() => remove(m.userId, true)}>{t("org.leave")}</button>
                      : o.isAdmin ? <button className="btn btn-danger btn-sm" onClick={() => remove(m.userId, false)}>{t("common.delete")}</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <section className="card" style={{ margin: 0 }}>
          <div className="card-head"><h2>{t("org.locations")}</h2>{o.isAdmin ? <button className="btn btn-secondary btn-sm" onClick={() => setDialog("location")}><Icon name="plus" />{t("common.add")}</button> : null}</div>
          {o.locations.length === 0 ? <p className="muted">{t("org.noLocations")}</p> : (
            <ul className="list-plain">
              {o.locations.map((l) => (
                <li key={l.id}>
                  <div><strong>{l.name}</strong><div className="muted small">{l.street}, {l.postalCode} {l.city} · {t("org.devices", { count: l.devices })}</div></div>
                  {o.isAdmin && l.devices === 0 ? <button className="btn btn-ghost btn-sm" aria-label={`${t("common.delete")} ${l.name}`} onClick={() => run(() => api(`/portal/organizations/${id}/locations/${l.id}`, { method: "DELETE" }), t("common.saved"))}><Icon name="close" /></button> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card" style={{ margin: 0 }}>
          <div className="card-head"><h2>{t("org.departments")}</h2>{o.isAdmin ? <button className="btn btn-secondary btn-sm" onClick={() => setDialog("department")}><Icon name="plus" />{t("common.add")}</button> : null}</div>
          {o.departments.length === 0 ? <p className="muted">{t("org.noDepartments")}</p> : (
            <ul className="list-plain">
              {o.departments.map((d) => (
                <li key={d.id}>
                  <div><strong>{d.name}</strong><div className="muted small">{o.locations.find((l) => l.id === d.locationId)?.name ?? t("org.anyLocation")} · {t("org.devices", { count: d.devices })}</div></div>
                  {o.isAdmin && d.devices === 0 ? <button className="btn btn-ghost btn-sm" aria-label={`${t("common.delete")} ${d.name}`} onClick={() => run(() => api(`/portal/organizations/${id}/departments/${d.id}`, { method: "DELETE" }), t("common.saved"))}><Icon name="close" /></button> : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Dialog open={dialog === "invite"} onClose={() => setDialog("")} title={t("org.invite")}
        footer={<><button className="btn btn-secondary" onClick={() => setDialog("")}>{t("common.cancel")}</button><button className="btn btn-primary" disabled={!invite.email || !invite.firstName || !invite.lastName} onClick={() => run(async () => { await api(`/portal/organizations/${id}/members`, { body: invite }); setInvite({ email: "", firstName: "", lastName: "", role: "ORG_STAFF", locale: "nl" }); }, t("org.invited"))}>{t("org.invite")}</button></>}>
        <p className="muted small">{t("org.inviteIntro")}</p>
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <TextField label={t("auth.email")} type="email" value={invite.email} onChange={(email) => setInvite({ ...invite, email })} required />
        <div className="grid grid-2" style={{ gap: "0 16px" }}>
          <TextField label={t("auth.firstName")} value={invite.firstName} onChange={(firstName) => setInvite({ ...invite, firstName })} required />
          <TextField label={t("auth.lastName")} value={invite.lastName} onChange={(lastName) => setInvite({ ...invite, lastName })} required />
          <SelectField label={t("org.role")} value={invite.role} onChange={(role) => setInvite({ ...invite, role })} options={["ORG_STAFF", "ORG_ADMIN"].map((r) => ({ value: r, label: t(`org.role.${r}` as never) }))} />
          <SelectField label={t("common.language")} value={invite.locale} onChange={(locale) => setInvite({ ...invite, locale })} options={[{ value: "nl", label: "Nederlands" }, { value: "en", label: "English" }]} />
        </div>
      </Dialog>

      <Dialog open={dialog === "location"} onClose={() => setDialog("")} title={t("org.addLocation")}
        footer={<><button className="btn btn-secondary" onClick={() => setDialog("")}>{t("common.cancel")}</button><button className="btn btn-primary" disabled={!loc.name || !loc.street || !loc.postalCode || !loc.city} onClick={() => run(async () => { await api(`/portal/organizations/${id}/locations`, { body: loc }); setLoc({ name: "", street: "", postalCode: "", city: "", country: "NL" }); }, t("common.saved"))}>{t("common.add")}</button></>}>
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <TextField label={t("org.name")} value={loc.name} onChange={(name) => setLoc({ ...loc, name })} required />
        <TextField label={t("org.street")} value={loc.street} onChange={(street) => setLoc({ ...loc, street })} required />
        <div className="grid grid-3" style={{ gap: "0 16px" }}>
          <TextField label={t("org.postalCode")} value={loc.postalCode} onChange={(postalCode) => setLoc({ ...loc, postalCode })} required />
          <TextField label={t("org.city")} value={loc.city} onChange={(city) => setLoc({ ...loc, city })} required />
          <TextField label={t("org.country")} value={loc.country} onChange={(country) => setLoc({ ...loc, country: country.toUpperCase().slice(0, 2) })} />
        </div>
      </Dialog>

      <Dialog open={dialog === "department"} onClose={() => setDialog("")} title={t("org.addDepartment")}
        footer={<><button className="btn btn-secondary" onClick={() => setDialog("")}>{t("common.cancel")}</button><button className="btn btn-primary" disabled={!dep.name} onClick={() => run(async () => { await api(`/portal/organizations/${id}/departments`, { body: { name: dep.name, locationId: dep.locationId || null } }); setDep({ name: "", locationId: "" }); }, t("common.saved"))}>{t("common.add")}</button></>}>
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <TextField label={t("org.name")} value={dep.name} onChange={(name) => setDep({ ...dep, name })} required />
        <SelectField label={t("devices.location")} value={dep.locationId} onChange={(locationId) => setDep({ ...dep, locationId })} options={[{ value: "", label: t("org.anyLocation") }, ...o.locations.map((l) => ({ value: l.id, label: l.name }))]} />
      </Dialog>
    </>
  );
}
