"use client";
// Manufacturer sign-in pages inside the website (D54): sign in, forgotten password (e-mail code in a pop-up) and
// the new-password page. There is no registration: Fermeditech sets up manufacturer accounts.
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { passwordProblems } from "@fermeditech/shared";
import { api, ApiError, type Me } from "@/lib/admin-api";
import { authPath, customerRequestPath, tr, type AuthArea, type AuthKey, type AuthLang } from "@/lib/manufacturer-auth";
import { Icon } from "../Icon";
import { PasswordInput } from "./PasswordInput";

type T = (k: AuthKey, v?: Record<string, string | number>) => string;
const useTr = (lang: AuthLang, area: AuthArea = "manufacturer"): T => (k, v) => tr(lang, k, v, area);
/** Hand-over from the code pop-up to the new-password page; kept in this browser tab only, never in the address. */
const resetKey = (area: AuthArea) => (area === "customer" ? "ft_cust_reset" : "ft_mfr_reset");
/** Where each area's accounts go after signing in, and the account type that belongs there. */
const HOME: Record<AuthArea, { path: string; type: string }> = { manufacturer: { path: "/manufacturer", type: "MANUFACTURER" }, customer: { path: "/customer", type: "CUSTOMER" } };

/** The API's error in the page language for the usual sign-in errors. */
function message(t: T, err: unknown): string {
  if (err instanceof ApiError) {
    const key = `err.${err.code}` as AuthKey;
    try { return t(key); } catch { /* not a known code */ }
    return err.status >= 500 ? t("err.generic") : err.message;
  }
  return t("err.generic");
}

// ───────────────────────────── building blocks

function Field({ label, value, onChange, type = "text", error, autoComplete, required, inputMode, autoFocus, className, maxLength }: {
  label: string; value: string; onChange: (v: string) => void; type?: string; error?: string; autoComplete?: string; required?: boolean;
  inputMode?: "email" | "numeric" | "text"; autoFocus?: boolean; className?: string; maxLength?: number;
}) {
  const id = useId();
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}{required ? <span className="form-req-star" aria-hidden="true"> *</span> : null}</label>
      <input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required={required} inputMode={inputMode}
        autoFocus={autoFocus} className={className} maxLength={maxLength} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-err` : undefined} />
      {error ? <p className="form-error" id={`${id}-err`}><Icon name="alert" />{error}</p> : null}
    </div>
  );
}

function Notice({ tone, children, focus }: { tone: "success" | "danger" | "info"; children: ReactNode; focus?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (focus) ref.current?.focus(); }, [focus, children]);
  return (
    <div ref={ref} tabIndex={focus ? -1 : undefined} className={`auth-notice auth-notice-${tone}`} role={tone === "danger" ? "alert" : "status"}>
      <Icon name={tone === "success" ? "check" : tone === "danger" ? "alert" : "info"} />
      <div>{children}</div>
    </div>
  );
}

function Head({ icon, title, intro }: { icon: string; title: string; intro?: ReactNode }) {
  return (
    <div className="auth-head">
      <span className="icon-circle"><Icon name={icon} /></span>
      <h1>{title}</h1>
      {intro ? <p className="form-intro">{intro}</p> : null}
    </div>
  );
}

function Submit({ busy, label, busyLabel, disabled }: { busy: boolean; label: string; busyLabel: string; disabled?: boolean }) {
  return (
    <button type="submit" className="btn btn-primary auth-submit" disabled={busy || disabled} aria-busy={busy || undefined}>
      {busy ? busyLabel : label}
    </button>
  );
}

/** The sum check every sign-in asks for. */
function Captcha({ t, answer, setAnswer, captcha, refresh, error }: { t: T; answer: string; setAnswer: (v: string) => void; captcha: { question: string } | null; refresh: () => void; error?: string }) {
  const id = useId();
  return (
    <div className="form-field">
      <label htmlFor={id}>{t("captcha")}<span className="form-req-star" aria-hidden="true"> *</span></label>
      <div className="auth-captcha-row">
        <span className="auth-captcha-sum" aria-hidden="true">{captcha ? `${captcha.question} =` : "…"}</span>
        <input id={id} type="text" inputMode="numeric" autoComplete="off" maxLength={3} value={answer} placeholder="?"
          onChange={(e) => setAnswer(e.target.value.replace(/\D/g, "").slice(0, 3))} aria-describedby={`${id}-q${error ? ` ${id}-err` : ""}`} aria-invalid={error ? true : undefined} />
        <button type="button" className="auth-captcha-refresh" onClick={refresh} aria-label={t("newSum")} title={t("newSum")}><Icon name="refresh" /></button>
      </div>
      <span className="visually-hidden" id={`${id}-q`}>{captcha ? t("captchaQuestion", { q: captcha.question }) : ""}</span>
      {error ? <p className="form-error" id={`${id}-err`}><Icon name="alert" />{error}</p> : null}
    </div>
  );
}

// ───────────────────────────── sign in

export function LoginForm({ lang, area = "manufacturer" }: { lang: AuthLang; area?: AuthArea }) {
  const t = useTr(lang, area);
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [captcha, setCaptcha] = useState<{ question: string; token: string } | null>(null);
  const [answer, setAnswer] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const newCaptcha = useCallback(() => { setAnswer(""); api<{ question: string; token: string }>("/auth/captcha").then(setCaptcha).catch(() => setCaptcha(null)); }, []);

  useEffect(() => {
    api<Me>("/auth/me").then((m) => { if (m.user?.type === HOME[area].type) router.replace(HOME[area].path); }).catch(() => {});
    newCaptcha();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const missing = {
      ...(email.trim() ? {} : { email: t("required") }), ...(password ? {} : { password: t("required") }), ...(answer ? {} : { captcha: t("required") }),
    };
    setErrors(missing); setError("");
    if (Object.keys(missing).length) return;
    setBusy(true);
    try {
      await api("/auth/login", { body: { email, password, area, captcha: captcha ? { token: captcha.token, answer } : undefined } });
      setPassword("");
      router.replace(HOME[area].path);
    } catch (err) {
      setError(message(t, err));
      newCaptcha(); // every sum is single-use
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form-card auth-card" onSubmit={submit} noValidate>
      <Head icon="user" title={t("signIn")} intro={t("signInIntro")} />
      {params.get("reset") ? <Notice tone="success">{t("resetDone")}</Notice> : null}
      {error ? <Notice tone="danger" focus>{error}</Notice> : null}
      <div className="auth-fields">
        <Field label={t("email")} type="email" inputMode="email" autoComplete="username" value={email} onChange={setEmail} required error={errors.email} autoFocus />
        <PasswordInput lang={lang} label={t("password")} value={password} onChange={setPassword} autoComplete="current-password" error={errors.password} />
        <Captcha t={t} answer={answer} setAnswer={setAnswer} captcha={captcha} refresh={newCaptcha} error={errors.captcha} />
      </div>
      <p className="auth-forgot"><a href={authPath(lang, "forgot", undefined, area)}>{t("forgot")}</a></p>
      <Submit busy={busy} label={t("signIn")} busyLabel={t("signingIn")} disabled={!captcha} />
      {area === "customer" ? <p className="auth-switch"><a href={customerRequestPath(lang)}>{t("requestAccess")}</a></p> : null}
    </form>
  );
}

// ───────────────────────────── forgotten password: e-mail → code pop-up → new-password page

export function ForgotForm({ lang, area = "manufacturer" }: { lang: AuthLang; area?: AuthArea }) {
  const t = useTr(lang, area);
  // The approval e-mail links here with ?email=…, so the address is already filled in.
  const [email, setEmail] = useState(() => (typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("email") ?? "").slice(0, 200));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);

  const send = async () => {
    await api(`/auth/${area}/password/forgot`, { body: { email: email.trim(), locale: lang } });
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) { setErrors({ email: t("required") }); return; }
    setErrors({}); setError(""); setBusy(true);
    try { await send(); setCodeOpen(true); } catch (err) { setError(message(t, err)); } finally { setBusy(false); }
  };

  return (
    <>
      <form className="form-card auth-card" onSubmit={submit} noValidate>
        <Head icon="lock" title={t("forgotTitle")} intro={t("forgotIntro")} />
        {error ? <Notice tone="danger" focus>{error}</Notice> : null}
        <div className="auth-fields">
          <Field label={t("email")} type="email" inputMode="email" autoComplete="email" value={email} onChange={setEmail} required error={errors.email} autoFocus />
        </div>
        <Submit busy={busy} label={t("sendCode")} busyLabel={t("sending")} />
        <p className="auth-switch"><a href={authPath(lang, "login", undefined, area)}>{t("toLogin")}</a></p>
      </form>
      {codeOpen ? <CodeDialog lang={lang} area={area} email={email.trim()} resend={send} onClose={() => setCodeOpen(false)} /> : null}
    </>
  );
}

const RESEND_AFTER = 30;

function CodeDialog({ lang, area, email, resend, onClose }: { lang: AuthLang; area: AuthArea; email: string; resend: () => Promise<void>; onClose: () => void }) {
  const t = useTr(lang, area);
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(RESEND_AFTER);

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal(); // native modal: focus stays inside, Esc closes; removed with the component
  }, []);
  useEffect(() => {
    if (wait <= 0) return;
    const h = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(h);
  }, [wait]);

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setInfo("");
    if (!/^\d{6}$/.test(code)) { setError(t("codeFormat")); return; }
    setError(""); setBusy(true);
    try {
      const r = await api<{ token: string }>(`/auth/${area}/password/verify-code`, { body: { email, code } });
      sessionStorage.setItem(resetKey(area), JSON.stringify({ token: r.token, email }));
      router.push(authPath(lang, "newPassword", undefined, area));
    } catch (err) {
      setError(err instanceof ApiError && err.code === "CODE_INVALID" ? t("codeWrong") : message(t, err));
      setBusy(false);
    }
  };
  const again = async () => {
    setError(""); setInfo("");
    try { await resend(); setCode(""); setWait(RESEND_AFTER); setInfo(t("resent")); } catch (err) { setError(message(t, err)); }
  };

  return (
    <dialog ref={ref} className="code-dialog" aria-labelledby={titleId} onClose={onClose} onCancel={onClose}>
      <form className="code-dialog-body" onSubmit={verify} noValidate>
        <button type="button" className="code-dialog-close" onClick={() => ref.current?.close()} aria-label={t("close")}><Icon name="close" /></button>
        <div className="auth-head">
          <span className="icon-circle"><Icon name="mail" /></span>
          <h2 id={titleId} style={{ fontSize: "1.5rem", marginBottom: "var(--space-2)" }}>{t("codeTitle")}</h2>
          <p className="form-intro">{t("codeIntro", { email })}</p>
        </div>
        {info ? <Notice tone="success">{info}</Notice> : null}
        <Field label={t("code")} value={code} onChange={(v) => { setCode(v.replace(/\D/g, "").slice(0, 6)); setError(""); }} inputMode="numeric" autoComplete="one-time-code"
          maxLength={6} className="code-input" required error={error} autoFocus />
        <Submit busy={busy} label={t("verify")} busyLabel={t("verifying")} disabled={code.length !== 6} />
        <div className="code-actions">
          <button type="button" className="link-button" onClick={again} disabled={wait > 0}>{wait > 0 ? t("resendIn", { n: wait }) : t("resend")}</button>
          <button type="button" className="link-button" onClick={() => ref.current?.close()}>{t("otherEmail")}</button>
        </div>
        <p className="form-hint" style={{ marginTop: "var(--space-3)" }}>{t("noMail")}</p>
      </form>
    </dialog>
  );
}

export function NewPasswordForm({ lang, area = "manufacturer" }: { lang: AuthLang; area?: AuthArea }) {
  const t = useTr(lang, area);
  const RESET_KEY = resetKey(area);
  const router = useRouter();
  const [reset, setReset] = useState<{ token: string; email: string } | null | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    try { setReset(JSON.parse(sessionStorage.getItem(RESET_KEY) ?? "null")); } catch { setReset(null); }
  }, []);

  if (reset === undefined) return <div className="form-card auth-card" aria-busy="true" />;
  if (!reset) {
    return (
      <div className="form-card auth-card">
        <Head icon="lock" title={t("newTitle")} />
        <Notice tone="info">{t("expired")}</Notice>
        <a className="btn btn-primary auth-submit" href={authPath(lang, "forgot", undefined, area)}>{t("startAgain")}</a>
        <p className="auth-switch"><a href={authPath(lang, "login", undefined, area)}>{t("toLogin")}</a></p>
      </div>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (passwordProblems(password).length) { setErrors({ password: t("passwordHint") }); return; }
    setErrors({}); setError(""); setBusy(true);
    try {
      await api("/auth/password/reset", { body: { token: reset.token, password } });
      sessionStorage.removeItem(RESET_KEY);
      router.replace(authPath(lang, "login", { reset: "1" }, area));
    } catch (err) {
      if (err instanceof ApiError && err.code === "TOKEN_INVALID") { sessionStorage.removeItem(RESET_KEY); setReset(null); return; }
      setError(message(t, err));
      setBusy(false);
    }
  };

  return (
    <form className="form-card auth-card" onSubmit={submit} noValidate>
      <Head icon="lock" title={t("newTitle")} intro={t("newIntro", { email: reset.email })} />
      {error ? <Notice tone="danger" focus>{error}</Notice> : null}
      <div className="auth-fields">
        <PasswordInput lang={lang} label={t("newPassword")} value={password} onChange={setPassword} autoComplete="new-password" rules error={errors.password} autoFocus />
      </div>
      <Submit busy={busy} label={t("save")} busyLabel={t("saving")} />
      <p className="auth-switch"><a href={authPath(lang, "login", undefined, area)}>{t("toLogin")}</a></p>
    </form>
  );
}
