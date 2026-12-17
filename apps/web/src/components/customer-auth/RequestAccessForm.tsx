"use client";
// Customer portal → request access (website): a care organisation asks for an account. Nothing is granted here;
// Fermeditech approves or rejects the request in the admin panel. Honeypot + minimum fill time against spam.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "../Icon";
import { postForm, refusalMessage } from "@/lib/post-form";
import { authPath, type AuthLang } from "@/lib/manufacturer-auth";

/** Longest comment allowed; the server checks the same limit (CustomerAccessController). */
const MESSAGE_MAX = 2000;

type Field = "organization" | "branch" | "name" | "email" | "phone" | "message";

const T = {
  title: ["Toegang aanvragen", "Request access"],
  intro: ["Vraag een account aan voor het klantenportaal. U ontvangt een e-mail zodra het klaarstaat.", "Request a customer portal account. We'll e-mail you once it's ready."],
  organization: ["Organisatie", "Organisation"],
  branch: ["Vestiging (optioneel)", "Branch (optional)"],
  branchHint: ["Laat leeg als u alle vestigingen wilt zien.", "Leave empty to see all branches."],
  name: ["Uw naam", "Your name"],
  email: ["Zakelijk e-mailadres", "Work e-mail address"],
  phone: ["Telefoonnummer", "Phone number"],
  message: ["Toelichting (optioneel)", "Comments (optional)"],
  submit: ["Aanvraag versturen", "Send request"],
  sending: ["Bezig met versturen…", "Sending…"],
  required: ["Vul dit veld in.", "Please fill in this field."],
  errEmail: ["Vul een geldig e-mailadres in.", "Enter a valid e-mail address."],
  errPhone: ["Vul een geldig telefoonnummer in.", "Enter a valid phone number."],
  errRegistered: ["Dit e-mailadres heeft al een account. Log in, of vraag een nieuw wachtwoord aan.", "This e-mail address already has an account. Sign in, or reset your password."],
  errRequested: ["Met dit e-mailadres is al een aanvraag verstuurd. Heeft u vragen? Neem contact met ons op.", "A request has already been sent with this e-mail address. Questions? Please contact us."],
  errGeneric: ["Er ging iets mis. Probeer het opnieuw of bel ons.", "Something went wrong. Please try again or call us."],
  doneTitle: ["Aanvraag ontvangen", "Request received"],
  doneText: ["Bedankt. U ontvangt een bevestiging per e-mail. Zodra wij uw aanvraag hebben goedgekeurd, krijgt u een e-mail om uw wachtwoord in te stellen.", "Thank you. You will receive a confirmation by e-mail. Once we have approved your request, you will get an e-mail to set your password."],
  toLogin: ["Terug naar inloggen", "Back to sign in"],
  haveAccount: ["Heeft u al een account? Inloggen", "Already have an account? Sign in"],
} as const;

export function RequestAccessForm({ lang }: { lang: AuthLang }) {
  const t = (k: keyof typeof T) => T[k][lang === "en" ? 1 : 0];
  const [v, setV] = useState<Record<Field, string>>({ organization: "", branch: "", name: "", email: "", phone: "", message: "" });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [errorText, setErrorText] = useState("");
  const startedAt = useRef(Date.now());
  const summaryRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state === "done") doneRef.current?.focus(); }, [state]);
  const login = authPath(lang, "login", undefined, "customer");

  const focusFirst = (e: Partial<Record<Field, string>>) => {
    const first = (Object.keys(e) as Field[])[0];
    if (first) requestAnimationFrame(() => document.getElementById(`ra-${first}`)?.focus());
  };
  const submit = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const e: Partial<Record<Field, string>> = {};
    if (v.organization.trim().length < 2) e.organization = t("required");
    if (v.name.trim().length < 2) e.name = t("required");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) e.email = t("errEmail");
    if (v.phone.trim() && (!/^[+0-9 ()-]*$/.test(v.phone) || v.phone.replace(/\D/g, "").length < 6)) e.phone = t("errPhone");
    setErrors(e);
    if (Object.keys(e).length) return focusFirst(e);
    setState("sending"); setErrorText("");
    const honeypot = (ev.currentTarget.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
    try {
      const res = await postForm("/api/public/customer-access-requests", { ...v, locale: lang, website: honeypot, startedAt: startedAt.current });
      const refused = await refusalMessage(res);
      if (refused) { setErrorText(refused); throw new Error("429"); }
      if (res.status === 409) {
        // One registration per e-mail address.
        const code = (await res.json().catch(() => null))?.error?.code;
        const server = { email: t(code === "EMAIL_REGISTERED" ? "errRegistered" : "errRequested") };
        setErrors(server); setState("idle"); return focusFirst(server);
      }
      if (res.status === 400) {
        const data = await res.json();
        const server: Partial<Record<Field, string>> = {};
        for (const d of data.error?.details ?? []) server[d.path as Field] = d.message;
        if (Object.keys(server).length) { setErrors(server); setState("idle"); return focusFirst(server); }
      }
      if (!res.ok) throw new Error(String(res.status));
      setState("done");
    } catch {
      setState("error");
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
  };

  const field = (name: Field, opts: { type?: string; required?: boolean; autoComplete?: string; multiline?: boolean; hint?: string } = {}) => {
    const id = `ra-${name}`;
    const err = errors[name];
    const describedBy = [opts.hint ? `${id}-hint` : "", err ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;
    const common = { id, name, value: v[name], required: opts.required, autoComplete: opts.autoComplete, "aria-invalid": err ? true : undefined, "aria-describedby": describedBy,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV((x) => ({ ...x, [name]: e.target.value })) };
    return (
      <div className="form-field">
        <label htmlFor={id}>{t(name)}{opts.required ? <span className="form-req-star" aria-hidden="true"> *</span> : null}</label>
        {opts.multiline ? <textarea {...common} rows={4} maxLength={MESSAGE_MAX} /> : <input {...common} type={opts.type ?? "text"} maxLength={200} />}
        {opts.multiline ? <p className="form-hint" style={{ textAlign: "right" }}>{v[name].length} / {MESSAGE_MAX}</p> : null}
        {opts.hint ? <p className="form-hint" id={`${id}-hint`}>{opts.hint}</p> : null}
        {err ? <p className="form-error" id={`${id}-err`} role="alert"><Icon name="alert" />{err}</p> : null}
      </div>
    );
  };

  if (state === "done") {
    return (
      <div className="form-card auth-card form-success" tabIndex={-1} ref={doneRef} role="status">
        <span className="icon-circle"><Icon name="check" /></span>
        <h1 style={{ fontSize: "1.75rem" }}>{t("doneTitle")}</h1>
        <p>{t("doneText")}</p>
        <a className="btn btn-secondary" href={login}>{t("toLogin")}</a>
      </div>
    );
  }

  return (
    <form className="form-card auth-card" onSubmit={submit} noValidate>
      <div className="auth-head">
        <span className="icon-circle"><Icon name="building" /></span>
        <h1>{t("title")}</h1>
        <p className="form-intro">{t("intro")}</p>
      </div>
      <div ref={summaryRef} tabIndex={-1} aria-live="assertive">
        {state === "error" ? <div className="form-summary" role="alert"><strong>{errorText || t("errGeneric")}</strong></div> : null}
      </div>
      <div className="auth-fields">
        {field("organization", { required: true, autoComplete: "organization" })}
        {field("branch", { hint: t("branchHint") })}
        {field("name", { required: true, autoComplete: "name" })}
        {field("email", { type: "email", required: true, autoComplete: "email" })}
        {field("phone", { type: "tel", autoComplete: "tel" })}
        {field("message", { multiline: true })}
      </div>
      <div className="hp" aria-hidden="true">
        <label htmlFor="ra-website">Website</label>
        <input id="ra-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <button type="submit" className="btn btn-primary auth-submit" disabled={state === "sending"}>{state === "sending" ? t("sending") : t("submit")}</button>
      <p className="auth-switch"><a href={login}>{t("haveAccount")}</a></p>
    </form>
  );
}
