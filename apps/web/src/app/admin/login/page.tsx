"use client";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, errorText, type Me } from "@/lib/admin-api";
import { Wordmark } from "@/components/site/Brand";
import { Alert, TextField } from "@/components/admin/ui";
import { Icon } from "@/components/Icon";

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
  const [showPassword, setShowPassword] = useState(false);
  const newCaptcha = () => { setAnswer(""); api<{ question: string; token: string }>("/auth/captcha").then(setCaptcha).catch(() => setCaptcha(null)); };
  const [busy, setBusy] = useState(false);

  const startSetup = async () => {
    const s = await api<{ qrDataUrl: string; secret: string }>("/auth/mfa/setup", { method: "POST" });
    setSetup(s);
    setStep("setup");
  };

  useEffect(() => {
    api<Me>("/auth/me").then(async (me) => {
      if (!me.user || me.user.type !== "ADMIN") { newCaptcha(); return setStep("password"); } // a partner session cannot use the admin panel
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
    <main className="admin-login" id="main">
      <aside className="admin-login-brand" aria-label="Fermeditech admin">
        <div className="admin-login-brand-top">
          <Wordmark /> <span className="admin-login-tag">Admin</span>
        </div>
        <div className="admin-login-pitch">
          <h2>Everything Fermeditech runs on, in one place.</h2>
          <ul>
            <li><Icon name="wrench" /><span><strong>Service &amp; holiday oxygen</strong>Maintenance, repairs, breakdowns and holiday delivery</span></li>
            <li><Icon name="users" /><span><strong>Contact &amp; manufacturers</strong>Contact messages, manufacturers and unit assignments</span></li>
          </ul>
        </div>
        <p className="admin-login-secure"><Icon name="shield" />Secure admin access. Every sign-in is logged.</p>
      </aside>

      <div className="admin-login-main">
        <div className="admin-login-panel">
          {error ? <Alert tone="danger">{error}</Alert> : null}

          {step === "loading" ? <p className="muted">Loading…</p> : null}

          {step === "password" ? (
            <form onSubmit={submitPassword} noValidate>
              <p className="admin-login-eyebrow">Admin only</p>
              <h1>Welcome back</h1>
              <p className="muted admin-login-lead">Sign in to the Fermeditech admin panel.</p>
              <TextField label="Email address" type="email" value={email} onChange={setEmail} required />
              <div className="field">
                <label htmlFor="admin-password">Password<span className="req-star" aria-hidden="true"> *</span></label>
                <div className="password-wrap">
                  <input id="admin-password" type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                  <button type="button" className="password-toggle" onClick={() => setShowPassword((v) => !v)} aria-pressed={showPassword} aria-controls="admin-password">
                    {showPassword ? "Hide" : "Show"}
                  </button>
                </div>
              </div>
              <div className="field captcha-field">
                <label htmlFor="captcha">Security check<span className="req-star" aria-hidden="true"> *</span></label>
                <div className="captcha-row">
                  <span className="captcha-sum" aria-hidden="true">{captcha ? `${captcha.question} =` : "…"}</span>
                  <input id="captcha" type="text" inputMode="numeric" autoComplete="off" maxLength={3} value={answer} onChange={(e) => setAnswer(e.target.value.replace(/\D/g, "").slice(0, 3))} required aria-describedby="captcha-q" placeholder="?" />
                  <button type="button" className="captcha-refresh" onClick={newCaptcha} aria-label="Show a different sum" title="Different sum"><Icon name="refresh" /></button>
                </div>
                <span className="visually-hidden" id="captcha-q">{captcha ? `What is ${captcha.question}?` : ""}</span>
              </div>
              <button className="btn btn-primary admin-login-submit" disabled={busy || !email || !password || !answer || !captcha}>
                {busy ? "Signing in…" : <>Sign in <Icon name="arrowRight" /></>}
              </button>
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
      </div>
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
