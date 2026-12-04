"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, errorText, type Me } from "@/lib/admin-api";
import { Wordmark } from "@/components/site/Brand";
import { Alert, TextField } from "@/components/admin/ui";

type Step = "password" | "mfa" | "setup" | "loading";

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next")?.startsWith("/admin") ? params.get("next")! : "/admin";
  const [step, setStep] = useState<Step>("loading");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [error, setError] = useState("");
  const [captcha, setCaptcha] = useState<{ question: string; token: string } | null>(null);
  const [answer, setAnswer] = useState("");
  const newCaptcha = () => { setAnswer(""); api<{ question: string; token: string }>("/auth/captcha").then(setCaptcha).catch(() => setCaptcha(null)); };
  const [busy, setBusy] = useState(false);

  const startSetup = async () => {
    const s = await api<{ qrDataUrl: string; secret: string }>("/auth/mfa/setup", { method: "POST" });
    setSetup(s);
    setStep("setup");
  };

  useEffect(() => {
    api<Me>("/auth/me").then(async (me) => {
      if (!me.user) { newCaptcha(); return setStep("password"); }
      if (!me.mfa.required || me.mfa.passed) return router.replace(next);
      if (me.mfa.enabled) return setStep("mfa");
      await startSetup().catch(() => setStep("password"));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api<{ mfa: string }>("/auth/login", { body: { email, password, captcha: captcha ? { token: captcha.token, answer } : undefined } });
      setPassword("");
      if (r.mfa === "NOT_REQUIRED") router.replace(next);
      else if (r.mfa === "REQUIRED") setStep("mfa");
      else await startSetup();
    } catch (err) {
      setError(errorText(err));
      newCaptcha(); // every answer is single-use
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/auth/mfa/verify", { body: { code: code.replace(/\s/g, "") } });
      router.replace(next);
    } catch (err) {
      setError(errorText(err));
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page" id="main">
      <div className="auth-card">
        <div className="brand">
          <Wordmark /> <span style={{ fontWeight: 600, color: "var(--color-text-muted)", fontSize: "1rem" }}>Admin</span>
        </div>
        {error ? <Alert tone="danger">{error}</Alert> : null}

        {step === "loading" ? <p className="muted">Loading…</p> : null}

        {step === "password" ? (
          <form onSubmit={submitPassword} noValidate>
            <h1>Sign in</h1>
            <p className="muted">Staff access only.</p>
            <TextField label="Email address" type="email" value={email} onChange={setEmail} required />
            <TextField label="Password" type="password" value={password} onChange={setPassword} required />
            <div className="field captcha-field">
              <label htmlFor="captcha">Security check: what is {captcha ? <strong>{captcha.question}</strong> : "…"}?</label>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input id="captcha" type="text" inputMode="numeric" autoComplete="off" maxLength={3} value={answer} onChange={(e) => setAnswer(e.target.value.replace(/\D/g, "").slice(0, 3))} required style={{ width: 120 }} />
                <button type="button" className="btn btn-ghost btn-sm" onClick={newCaptcha}>New sum</button>
              </div>
            </div>
            <button className="btn btn-primary" disabled={busy || !email || !password || !answer || !captcha}>{busy ? "Signing in…" : "Sign in"}</button>
            <p className="small" style={{ marginTop: 16, textAlign: "center" }}><a href="/admin/reset-password">Forgot your password?</a></p>
          </form>
        ) : null}

        {step === "setup" && setup ? (
          <form onSubmit={submitCode}>
            <h1>Set up two-factor authentication</h1>
            <p className="muted">Scan this QR code with an authenticator app (for example Microsoft Authenticator, Google Authenticator or 1Password), then enter the 6-digit code.</p>
            <div className="qr"><img src={setup.qrDataUrl} alt="QR code for your authenticator app" width={200} height={200} /></div>
            <details style={{ marginBottom: 16 }}>
              <summary className="small">Can't scan? Enter this key manually</summary>
              <p className="mono" style={{ wordBreak: "break-all", marginTop: 8 }}>{setup.secret}</p>
            </details>
            <CodeField code={code} setCode={setCode} />
            <button className="btn btn-primary" disabled={busy || code.length !== 6}>{busy ? "Verifying…" : "Verify and continue"}</button>
          </form>
        ) : null}

        {step === "mfa" ? (
          <form onSubmit={submitCode}>
            <h1>Two-factor verification</h1>
            <p className="muted">Enter the 6-digit code from your authenticator app.</p>
            <CodeField code={code} setCode={setCode} />
            <button className="btn btn-primary" disabled={busy || code.length !== 6}>{busy ? "Verifying…" : "Verify"}</button>
          </form>
        ) : null}
      </div>
      <p className="admin-copyright">© {new Date().getFullYear()} Fermeditech B.V. All rights reserved.</p>
    </main>
  );
}

function CodeField({ code, setCode }: { code: string; setCode: (v: string) => void }) {
  return (
    <div className="field">
      <label htmlFor="otp">Authentication code</label>
      <input
        id="otp"
        className="code-input"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        autoFocus
      />
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginInner />
    </Suspense>
  );
}
