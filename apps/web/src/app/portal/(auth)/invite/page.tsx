"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Checkbox, TextField } from "@/components/admin/ui";
import { AuthFrame } from "@/components/portal/AuthFrame";

function Inner() {
  const token = useSearchParams().get("token");
  const router = useRouter();
  const [info, setInfo] = useState<{ email: string; firstName: string; lastName: string; organizations: string[] } | null>(null);
  const [f, setF] = useState({ firstName: "", lastName: "", password: "", privacyAck: false });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!token) return;
    api(`/auth/invite?token=${encodeURIComponent(token)}`).then((r) => { setInfo(r); setF((x) => ({ ...x, firstName: r.firstName, lastName: r.lastName })); }).catch((e) => setError(errorText(e)));
  }, [token]);
  return (
    <AuthFrame>
      {(t, lang) => (
        <form onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError("");
          try { await api("/auth/invite/accept", { body: { token, ...f } }); router.replace("/portal"); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
        }} noValidate>
          <h1>{t("auth.inviteTitle")}</h1>
          {!token ? <Alert tone="danger">{t("auth.missingToken")}</Alert> : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {info ? (
            <>
              <p className="muted">{t("auth.inviteIntro", { orgs: info.organizations.join(", ") || "Fermeditech" })}</p>
              <p><span className="muted small">{t("auth.email")}</span><br /><strong>{info.email}</strong></p>
              <div className="grid grid-2" style={{ gap: "0 16px" }}>
                <TextField label={t("auth.firstName")} value={f.firstName} onChange={(firstName) => setF({ ...f, firstName })} required />
                <TextField label={t("auth.lastName")} value={f.lastName} onChange={(lastName) => setF({ ...f, lastName })} required />
              </div>
              <TextField label={t("auth.password")} type="password" value={f.password} onChange={(password) => setF({ ...f, password })} required hint={t("auth.passwordHint")} />
              <Checkbox label={t("auth.privacy")} checked={f.privacyAck} onChange={(privacyAck) => setF({ ...f, privacyAck })} />
              <p className="small"><a href={lang === "en" ? "/en/privacy-policy" : "/nl/privacybeleid"} target="_blank" rel="noopener">{lang === "en" ? "Privacy statement" : "Privacyverklaring"}</a></p>
              <button className="btn btn-primary" disabled={busy || !f.privacyAck || f.password.length < 12}>{t("auth.accept")}</button>
            </>
          ) : null}
        </form>
      )}
    </AuthFrame>
  );
}
export default function Invite() {
  return <Suspense><Inner /></Suspense>;
}
