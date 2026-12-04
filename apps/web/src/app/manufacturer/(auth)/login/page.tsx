"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, errorText, type Me } from "@/lib/admin-api";
import { Alert, TextField } from "@/components/admin/ui";
import { MfrAuthFrame, safeMfrNext } from "@/components/manufacturer/MfrAuthFrame";

function Inner() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeMfrNext(params.get("next"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<Me>("/auth/me").then((me) => { if (me.user?.type === "MANUFACTURER") router.replace(next); }).catch(() => {}); }, [next, router]);
  return (
    <MfrAuthFrame>
      <form onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError("");
        try {
          await api("/auth/login", { body: { email, password } });
          const me = await api<Me>("/auth/me");
          if (me.user?.type !== "MANUFACTURER") { await api("/auth/logout", { method: "POST" }); setError("This sign-in page is for manufacturer accounts. Customers use the customer portal; staff use the admin panel."); return; }
          router.replace(next);
        } catch (err) { setError(errorText(err)); } finally { setBusy(false); setPassword(""); }
      }} noValidate>
        <h1>Sign in</h1>
        <p className="muted">See your products at Fermeditech, where each unit is and its complete history.</p>
        {params.get("reset") ? <Alert tone="success">Your password has been set. You can sign in now.</Alert> : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <TextField label="E-mail address" type="email" value={email} onChange={setEmail} required />
        <TextField label="Password" type="password" value={password} onChange={setPassword} required />
        <button className="btn btn-primary" disabled={busy || !email || !password}>{busy ? "Signing in…" : "Sign in"}</button>
        <p className="small" style={{ marginTop: 20, textAlign: "center" }}><a href="/manufacturer/forgot-password">Forgot your password?</a></p>
        <p className="small muted" style={{ textAlign: "center" }}>Accounts are created by Fermeditech. Need access? Contact your Fermeditech account manager.</p>
      </form>
    </MfrAuthFrame>
  );
}
export default function Login() { return <Suspense><Inner /></Suspense>; }
