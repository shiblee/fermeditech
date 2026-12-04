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
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <MfrAuthFrame>
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError("");
        try { await api("/auth/password/reset", { body: { token, password } }); router.replace("/manufacturer/login?reset=1"); } catch (err) { setError(errorText(err)); } finally { setBusy(false); }
      }} noValidate>
        <h1>Choose a new password</h1>
        {!token ? <Alert tone="danger">This link is incomplete. Open the link from the e-mail again.</Alert> : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <TextField label="New password" type="password" value={password} onChange={setPassword} required hint="At least 12 characters, with letters and at least one number." />
        <button className="btn btn-primary" disabled={busy || !token || password.length < 12}>Save</button>
      </form>
    </MfrAuthFrame>
  );
}
export default function Reset() { return <Suspense><Inner /></Suspense>; }
