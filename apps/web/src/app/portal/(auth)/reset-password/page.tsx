"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { Alert, TextField } from "@/components/admin/ui";
import { AuthFrame } from "@/components/portal/AuthFrame";

function Inner() {
  const token = useSearchParams().get("token");
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <AuthFrame>
      {(t) => (
        <form onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError("");
          try { await api("/auth/password/reset", { body: { token, password } }); router.replace("/portal/login?reset=1"); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
        }} noValidate>
          <h1>{t("auth.resetTitle")}</h1>
          {!token ? <Alert tone="danger">{t("auth.missingToken")}</Alert> : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <TextField label={t("auth.newPassword")} type="password" value={password} onChange={setPassword} required hint={t("auth.passwordHint")} />
          <button className="btn btn-primary" disabled={busy || !token || password.length < 12}>{t("common.save")}</button>
        </form>
      )}
    </AuthFrame>
  );
}
export default function Reset() {
  return <Suspense><Inner /></Suspense>;
}
