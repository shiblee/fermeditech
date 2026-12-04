"use client";
import { useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, TextField } from "@/components/admin/ui";
import { MfrAuthFrame } from "@/components/manufacturer/MfrAuthFrame";

export default function Forgot() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <MfrAuthFrame>
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError("");
        try { await api("/auth/password/forgot", { body: { email } }); setSent(true); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
      }} noValidate>
        <h1>Forgot your password?</h1>
        {sent ? <Alert tone="success">If an account exists for this address, we have sent a link to choose a new password. It is valid for 1 hour.</Alert> : <p className="muted">Enter your e-mail address and we will send you a link to choose a new password.</p>}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {!sent ? (
          <>
            <TextField label="E-mail address" type="email" value={email} onChange={setEmail} required />
            <button className="btn btn-primary" disabled={busy || !email}>Send link</button>
          </>
        ) : null}
        <p className="small" style={{ marginTop: 20, textAlign: "center" }}><a href="/manufacturer/login">Back to sign in</a></p>
      </form>
    </MfrAuthFrame>
  );
}
