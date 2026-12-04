"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { Alert, TextField } from "@/components/admin/ui";
import { MfrAuthFrame } from "@/components/manufacturer/MfrAuthFrame";

function Inner() {
  const token = useSearchParams().get("token");
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <MfrAuthFrame>
      <form onSubmit={async (e) => {
        e.preventDefault();
        if (password !== confirm) return setError("The passwords do not match.");
        setBusy(true); setError("");
        try { await api("/auth/account-invite/accept", { body: { token, password } }); router.replace("/manufacturer/login?reset=1"); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
      }} noValidate>
        <h1>Activate your account</h1>
        <p className="muted">Choose a password for the Fermeditech manufacturer portal.</p>
        {!token ? <Alert tone="danger">This link is incomplete. Open the link from the invitation e-mail again.</Alert> : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <TextField label="Password" type="password" value={password} onChange={setPassword} required hint="At least 12 characters, with letters and at least one number." />
        <TextField label="Repeat password" type="password" value={confirm} onChange={setConfirm} required />
        <button className="btn btn-primary" disabled={busy || !token || password.length < 12 || !confirm}>Activate account</button>
      </form>
    </MfrAuthFrame>
  );
}
export default function AcceptInvite() { return <Suspense><Inner /></Suspense>; }
