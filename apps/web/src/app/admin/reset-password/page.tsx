"use client";
// Admin password reset: request a link (no token) or set a new password (with token).
// Two-factor authentication is still required after signing in with the new password.
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { Wordmark } from "@/components/site/Brand";
import { Alert, TextField } from "@/components/admin/ui";

function Inner() {
  const token = useSearchParams().get("token");
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      if (token) { await api("/auth/password/reset", { body: { token, password } }); router.replace("/admin/login"); }
      else { await api("/auth/password/forgot", { body: { email } }); setSent(true); }
    } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
  };
  return (
    <main className="auth-page" id="main">
      <div className="auth-card">
        <div className="brand"><Wordmark /> <span style={{ fontWeight: 600, color: "var(--color-text-muted)", fontSize: "1rem" }}>Admin</span></div>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <form onSubmit={submit} noValidate>
          {token ? (
            <>
              <h1>Set a new password</h1>
              <TextField label="New password" type="password" value={password} onChange={setPassword} required hint="At least 12 characters, with letters and at least one number." />
              <button className="btn btn-primary" disabled={busy || password.length < 12}>Save password</button>
            </>
          ) : sent ? (
            <><h1>Check your e-mail</h1><p>If an account belongs to this address, we have sent a reset link. It is valid for 1 hour.</p></>
          ) : (
            <>
              <h1>Forgot your password?</h1>
              <p className="muted">Enter your e-mail address and we will send you a link to set a new password.</p>
              <TextField label="Email address" type="email" value={email} onChange={setEmail} required />
              <button className="btn btn-primary" disabled={busy || !email}>Send link</button>
            </>
          )}
          <p className="small" style={{ marginTop: 16, textAlign: "center" }}><a href="/admin/login">Back to sign in</a></p>
        </form>
      </div>
    </main>
  );
}
export default function AdminReset() {
  return <Suspense><Inner /></Suspense>;
}
