"use client";
import { useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, TextField } from "@/components/admin/ui";
import { AuthFrame } from "@/components/portal/AuthFrame";

export default function Forgot() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <AuthFrame>
      {(t) => (
        <form onSubmit={async (e) => {
          e.preventDefault(); setBusy(true); setError("");
          try { await api("/auth/password/forgot", { body: { email } }); setSent(true); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
        }} noValidate>
          <h1>{t("auth.forgotTitle")}</h1>
          {sent ? <Alert tone="success">{t("auth.forgotSent")}</Alert> : <p className="muted">{t("auth.forgotIntro")}</p>}
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {!sent ? (
            <>
              <TextField label={t("auth.email")} type="email" value={email} onChange={setEmail} required />
              <button className="btn btn-primary" disabled={busy || !email}>{t("auth.sendLink")}</button>
            </>
          ) : null}
          <p className="small" style={{ marginTop: 20, textAlign: "center" }}><a href="/portal/login">{t("auth.toLogin")}</a></p>
        </form>
      )}
    </AuthFrame>
  );
}
