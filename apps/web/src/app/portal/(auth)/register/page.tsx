"use client";
import { useState } from "react";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { Alert, Checkbox, TextField } from "@/components/admin/ui";
import { AuthFrame } from "@/components/portal/AuthFrame";

export default function Register() {
  const [f, setF] = useState({ firstName: "", lastName: "", email: "", phone: "", password: "", privacyAck: false, marketingOptIn: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [closed, setClosed] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });

  return (
    <AuthFrame>
      {(t, lang) => {
        if (done) return (
          <>
            <h1>{t("auth.checkEmailTitle")}</h1>
            <p>{t("auth.checkEmail", { email: f.email })}</p>
            <a className="btn btn-secondary" href="/portal/login">{t("auth.toLogin")}</a>
          </>
        );
        const submit = async (e: React.FormEvent) => {
          e.preventDefault();
          setBusy(true); setError(""); setErrors({});
          try {
            await api("/auth/register", { body: { ...f, locale: lang } });
            setDone(true);
          } catch (err) {
            if (err instanceof ApiError && err.code === "REGISTRATION_CLOSED") setClosed(true);
            else if (err instanceof ApiError && Array.isArray(err.details)) setErrors(Object.fromEntries((err.details as { path: string; message: string }[]).map((d) => [d.path, d.message])));
            else setError(errorText(err));
          } finally { setBusy(false); }
        };
        return (
          <form onSubmit={submit} noValidate>
            <h1>{t("auth.register")}</h1>
            <p className="muted">{t("auth.registerIntro")}</p>
            {closed ? <Alert tone="info">{t("auth.closed")}</Alert> : null}
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="grid grid-2" style={{ gap: "0 16px" }}>
              <TextField label={t("auth.firstName")} value={f.firstName} onChange={(firstName) => set({ firstName })} required error={errors.firstName} />
              <TextField label={t("auth.lastName")} value={f.lastName} onChange={(lastName) => set({ lastName })} required error={errors.lastName} />
            </div>
            <TextField label={t("auth.email")} type="email" value={f.email} onChange={(email) => set({ email })} required error={errors.email} />
            <TextField label={`${t("auth.phone")} (${t("common.optional")})`} type="tel" value={f.phone} onChange={(phone) => set({ phone })} error={errors.phone} />
            <TextField label={t("auth.password")} type="password" value={f.password} onChange={(password) => set({ password })} required hint={t("auth.passwordHint")} error={errors.password} />
            <Checkbox label={t("auth.privacy")} checked={f.privacyAck} onChange={(privacyAck) => set({ privacyAck })} />
            {errors.privacyAck ? <p className="small" style={{ color: "var(--color-danger)" }}>{errors.privacyAck}</p> : null}
            <Checkbox label={t("auth.marketing")} checked={f.marketingOptIn} onChange={(marketingOptIn) => set({ marketingOptIn })} />
            <p className="small"><a href={lang === "en" ? "/en/privacy-policy" : "/nl/privacybeleid"} target="_blank" rel="noopener">{lang === "en" ? "Privacy statement" : "Privacyverklaring"}</a></p>
            <button className="btn btn-primary" disabled={busy || closed}>{busy ? t("auth.registering") : t("auth.register")}</button>
            <p className="small muted" style={{ marginTop: 20, textAlign: "center" }}>{t("auth.haveAccount")} <a href="/portal/login">{t("auth.signIn")}</a></p>
          </form>
        );
      }}
    </AuthFrame>
  );
}
