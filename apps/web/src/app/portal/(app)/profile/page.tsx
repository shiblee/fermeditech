"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useT } from "@/lib/portal-i18n";
import { Alert, Checkbox, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";

interface Profile { email: string; firstName: string; lastName: string; phone: string | null; locale: string; marketingOptIn: boolean; address: { street: string | null; postalCode: string | null; city: string | null; country: string | null } }

export default function ProfilePage() {
  const t = useT();
  const toast = useToast();
  const [p, setP] = useState<Profile | null>(null);
  const [f, setF] = useState({ firstName: "", lastName: "", phone: "", locale: "nl", marketingOptIn: false, street: "", postalCode: "", city: "", country: "NL" });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [error, setError] = useState("");
  const [pwError, setPwError] = useState("");
  const [mail, setMail] = useState({ newEmail: "", password: "", sent: false, error: "" });
  useEffect(() => {
    api<Profile>("/portal/profile").then((r) => {
      setP(r);
      setF({ firstName: r.firstName, lastName: r.lastName, phone: r.phone ?? "", locale: r.locale, marketingOptIn: r.marketingOptIn, street: r.address.street ?? "", postalCode: r.address.postalCode ?? "", city: r.address.city ?? "", country: r.address.country ?? "NL" });
    }).catch((e) => setError(errorText(e)));
  }, []);
  if (!p) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={8} />;
  const set = (x: Partial<typeof f>) => setF({ ...f, ...x });

  return (
    <>
      <div className="page-header"><div><h1>{t("profile.title")}</h1><p>{p.email}</p></div></div>
      <div className="split">
        <form className="card" onSubmit={async (e) => {
          e.preventDefault(); setError("");
          try {
            await api("/portal/profile", { method: "PUT", body: { firstName: f.firstName, lastName: f.lastName, phone: f.phone, locale: f.locale, marketingOptIn: f.marketingOptIn, address: { street: f.street, postalCode: f.postalCode, city: f.city, country: f.country } } });
            toast(t("common.saved"));
          } catch (err) { setError(errorText(err)); }
        }}>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <section className="form-section">
            <h2>{t("profile.personal")}</h2>
            <div className="grid grid-2" style={{ gap: "0 20px" }}>
              <TextField label={t("auth.firstName")} value={f.firstName} onChange={(firstName) => set({ firstName })} required />
              <TextField label={t("auth.lastName")} value={f.lastName} onChange={(lastName) => set({ lastName })} required />
              <TextField label={t("auth.phone")} type="tel" value={f.phone} onChange={(phone) => set({ phone })} />
            </div>

          </section>
          <section className="form-section">
            <h2>{t("profile.address")}</h2>
            <TextField label={t("org.street")} value={f.street} onChange={(street) => set({ street })} />
            <div className="grid grid-3" style={{ gap: "0 20px" }}>
              <TextField label={t("org.postalCode")} value={f.postalCode} onChange={(postalCode) => set({ postalCode })} />
              <TextField label={t("org.city")} value={f.city} onChange={(city) => set({ city })} />
              <TextField label={t("org.country")} value={f.country} onChange={(country) => set({ country: country.toUpperCase().slice(0, 2) })} />
            </div>
          </section>
          <section className="form-section">
            <h2>{t("profile.preferences")}</h2>
            <SelectField label={t("common.language")} value={f.locale} onChange={(locale) => set({ locale })} options={[{ value: "nl", label: "Nederlands" }, { value: "en", label: "English" }]} />
            <Checkbox label={t("auth.marketing")} checked={f.marketingOptIn} onChange={(marketingOptIn) => set({ marketingOptIn })} />
          </section>
          <button className="btn btn-primary" style={{ marginTop: 16 }}>{t("common.save")}</button>
        </form>
        <aside>
          <form className="card" onSubmit={async (e) => {
            e.preventDefault(); setPwError("");
            try { await api("/auth/password", { body: pw }); setPw({ currentPassword: "", newPassword: "" }); toast(t("profile.passwordChanged")); } catch (err) { setPwError(errorText(err)); }
          }}>
            <h2>{t("profile.password")}</h2>
            {pwError ? <Alert tone="danger">{pwError}</Alert> : null}
            <TextField label={t("auth.currentPassword")} type="password" value={pw.currentPassword} onChange={(currentPassword) => setPw({ ...pw, currentPassword })} />
            <TextField label={t("auth.newPassword")} type="password" value={pw.newPassword} onChange={(newPassword) => setPw({ ...pw, newPassword })} hint={t("auth.passwordHint")} />
            <button className="btn btn-secondary" disabled={!pw.currentPassword || pw.newPassword.length < 12}>{t("profile.password")}</button>
          </form>
          <form className="card" onSubmit={async (e) => {
            e.preventDefault();
            try { await api("/auth/email/change", { body: { newEmail: mail.newEmail, password: mail.password } }); setMail({ newEmail: mail.newEmail, password: "", sent: true, error: "" }); }
            catch (err) { setMail({ ...mail, error: errorText(err) }); }
          }}>
            <h2>{t("profile.changeEmail")}</h2>
            {mail.sent ? <Alert tone="success">{t("profile.changeEmailSent", { email: mail.newEmail })}</Alert> : null}
            {mail.error ? <Alert tone="danger">{mail.error}</Alert> : null}
            <TextField label={t("profile.newEmail")} type="email" value={mail.newEmail} onChange={(newEmail) => setMail({ ...mail, newEmail, sent: false })} />
            <TextField label={t("auth.currentPassword")} type="password" value={mail.password} onChange={(password) => setMail({ ...mail, password })} />
            <button className="btn btn-secondary" disabled={!mail.newEmail || !mail.password}>{t("profile.changeEmail")}</button>
          </form>
          <section className="card">
            <h2>{t("profile.privacy")}</h2>
            <p className="small">{t("profile.privacyText")}</p>
            <div style={{ display: "grid", gap: 8 }}>
              <a className="btn btn-secondary" href="/api/portal/privacy/export" download>{t("profile.downloadData")}</a>
              <button type="button" className="btn btn-ghost" onClick={async () => {
                if (!confirm(t("profile.confirmDelete"))) return;
                try { const r = await api<{ reference: string }>("/portal/privacy/requests", { body: { type: "ERASURE" } }); toast(t("profile.deleteRequested").replace("{ref}", r.reference)); } catch (e) { toast(errorText(e), true); }
              }}>{t("profile.requestDelete")}</button>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
