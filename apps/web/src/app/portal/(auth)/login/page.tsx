"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, errorText, type Me } from "@/lib/admin-api";
import { Alert, TextField } from "@/components/admin/ui";
import { AuthFrame, safeNext } from "@/components/portal/AuthFrame";

function Inner() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Me>("/auth/me").then((m) => { if (m.user?.type === "CUSTOMER") router.replace(next); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ mfa: string }>("/auth/login", { body: { email, password } });
      setPassword("");
      router.replace(r.mfa === "NOT_REQUIRED" ? next : "/admin/login");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      {(t) => (
        <form onSubmit={submit} noValidate>
          <h1>{t("auth.signIn")}</h1>
          <p className="muted">{t("auth.signInIntro")}</p>
          {params.get("verified") ? <Alert tone="success">{t("auth.verified")}</Alert> : null}
          {params.get("reset") ? <Alert tone="success">{t("auth.resetDone")}</Alert> : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <TextField label={t("auth.email")} type="email" value={email} onChange={setEmail} required />
          <TextField label={t("auth.password")} type="password" value={password} onChange={setPassword} required />
          <p className="small" style={{ marginTop: -8 }}><a href="/portal/forgot-password">{t("auth.forgot")}</a></p>
          <button className="btn btn-primary" disabled={busy || !email || !password}>{busy ? t("auth.signingIn") : t("auth.signIn")}</button>
          <p className="small muted" style={{ marginTop: 20, textAlign: "center" }}>{t("auth.noAccount")} <a href="/portal/register">{t("auth.createAccount")}</a></p>
        </form>
      )}
    </AuthFrame>
  );
}

export default function PortalLogin() {
  return <Suspense><Inner /></Suspense>;
}
