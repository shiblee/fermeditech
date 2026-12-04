"use client";
// Accessible inquiry form (spec §23): visible labels, inline errors (focus moves to the first one),
// privacy notice, honeypot + minimum fill time against spam. No third-party scripts.
import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";

type Field = "name" | "email" | "phone" | "organization" | "address" | "postalCode" | "subject" | "message";

const MESSAGE_MAX = 2000;

export function ContactForm({ labels, locale, inquiryType, privacyHref, emergencyPhone, emergencyHref, title, intro }: {
  labels: Record<string, string>;
  locale: string;
  inquiryType: string;
  privacyHref?: string;
  emergencyPhone?: string;
  emergencyHref?: string;
  title?: string;
  intro?: string;
}) {
  const t = (k: string) => labels[k] ?? k;
  const [values, setValues] = useState<Record<string, string>>({});
  // Product and quotation buttons link here with ?type=…&product=…&subject=… to pre-fill the form.
  const [type, setType] = useState(inquiryType);
  const [productId, setProductId] = useState<string | undefined>();
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const allowed = ["CONTACT", "PRODUCT_INFO", "SALES_QUOTE", "RENTAL", "MAINTENANCE", "TRAINING", "CONSULTATION"];
    if (inquiryType === "CONTACT" && allowed.includes(p.get("type") ?? "")) setType(p.get("type")!);
    if (/^[0-9a-f-]{36}$/i.test(p.get("product") ?? "")) setProductId(p.get("product")!);
    const subject = p.get("subject");
    if (subject) setValues((v) => ({ ...v, subject: subject.slice(0, 200) }));
  }, [inquiryType]);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [reference, setReference] = useState<string | null>(null);
  const startedAt = useRef(Date.now());
  const summaryRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state === "done") doneRef.current?.focus();
  }, [state]);

  const set = (k: Field) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValues((v) => ({ ...v, [k]: e.target.value }));

  const validate = () => {
    const e: Partial<Record<Field, string>> = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email ?? "")) e.email = t("form.errorEmail");
    if (!(values.subject ?? "").trim()) e.subject = t("form.errorSubject");
    if (!(values.message ?? "").trim()) e.message = t("form.errorMessage");
    return e;
  };

  const submit = async (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    const first = (Object.keys(e) as Field[])[0];
    if (first) {
      // Errors are shown under each field; move to the first one.
      requestAnimationFrame(() => document.getElementById(`cf-${first}`)?.focus());
      return;
    }
    setState("sending");
    const honeypot = (ev.currentTarget.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
    const csrf = document.cookie.match(/(?:^|;\s*)ft_csrf=([^;]+)/)?.[1];
    try {
      const res = await fetch("/api/public/inquiries", {
        method: "POST",
        headers: { "content-type": "application/json", ...(csrf ? { "x-csrf-token": decodeURIComponent(csrf) } : {}) },
        body: JSON.stringify({
          type, ...(productId ? { productId } : {}), locale, source: location.pathname, website: honeypot, startedAt: startedAt.current,
          name: values.name ?? "", email: values.email ?? "", phone: values.phone ?? "",
          organization: values.organization ?? "", address: values.address ?? "", postalCode: values.postalCode ?? "",
          subject: values.subject ?? "", message: values.message ?? "",
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = await res.json();
      setReference(data.reference);
      setState("done");
      window.dispatchEvent(new CustomEvent("ft:track", { detail: { type: "form_submit", label: "contact" } }));
      setValues({});
    } catch {
      setState("error");
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
  };

  const field = (name: Field, label: string, opts: { type?: string; required?: boolean; autoComplete?: string; multiline?: boolean; wide?: boolean } = {}) => {
    const id = `cf-${name}`;
    const err = errors[name];
    const common = {
      id, name, value: values[name] ?? "", onChange: set(name), required: opts.required, autoComplete: opts.autoComplete,
      "aria-invalid": err ? true : undefined, "aria-describedby": err ? `${id}-err` : undefined,
    };
    return (
      <div className={`form-field${opts.wide ? " form-field-wide" : ""}`}>
        <label htmlFor={id}>
          {label} <span className="form-req">({opts.required ? t("form.required") : t("form.optional")})</span>
        </label>
        {opts.multiline ? (
          <div className="textarea-wrap">
            <textarea {...common} rows={6} maxLength={MESSAGE_MAX} />
            <span className="form-count" aria-hidden="true">{(values[name] ?? "").length} / {MESSAGE_MAX}</span>
          </div>
        ) : <input {...common} type={opts.type ?? "text"} maxLength={name === "postalCode" ? 12 : name === "name" ? 160 : 200} />}
        {err ? <p className="form-error" id={`${id}-err`} role="alert"><Icon name="alert" />{err}</p> : null}
      </div>
    );
  };

  if (state === "done") {
    return (
      <div className="form-card form-success" tabIndex={-1} ref={doneRef} role="status">
        <span className="icon-circle"><Icon name="check" /></span>
        <h2>{t("form.successTitle")}</h2>
        <p>{reference ? t("form.successText").replace("{ref}", reference) : t("form.successNoRef")}</p>
        <button type="button" className="btn btn-secondary" onClick={() => { startedAt.current = Date.now(); setState("idle"); }}>{t("form.another")}</button>
      </div>
    );
  }

  return (
    <form className="form-card contact-form" onSubmit={submit} noValidate aria-labelledby={title ? "cf-title" : undefined}>
      {title ? <h2 id="cf-title">{title}</h2> : null}
      {intro ? <p className="form-intro">{intro}</p> : null}
      {emergencyPhone ? (
        <p className="form-emergency"><Icon name="phone" />{t("form.emergencyNote")} <a href={emergencyHref}>{emergencyPhone}</a></p>
      ) : null}
      <div ref={summaryRef} tabIndex={-1} aria-live="assertive">
        {state === "error" ? <div className="form-summary" role="alert"><strong>{t("form.errorGeneric")}</strong></div> : null}
      </div>
      <div className="form-grid">
        {field("name", t("form.name"), { autoComplete: "name" })}
        {field("email", t("form.email"), { type: "email", required: true, autoComplete: "email" })}
        {field("phone", t("form.phone"), { type: "tel", autoComplete: "tel" })}
        {field("organization", t("form.organization"), { autoComplete: "organization" })}
        {field("address", t("form.address"), { autoComplete: "street-address" })}
        {field("postalCode", t("form.postalCode"), { autoComplete: "postal-code" })}
        {field("subject", t("form.subject"), { required: true, wide: true })}
        {field("message", t("form.message"), { required: true, multiline: true, wide: true })}
      </div>
      {/* Honeypot: hidden from people and assistive technology; bots tend to fill it. */}
      <div className="hp" aria-hidden="true">
        <label htmlFor="cf-website">Website</label>
        <input id="cf-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <button type="submit" className="btn btn-primary btn-submit" disabled={state === "sending"}>
        {state === "sending" ? t("form.sending") : <>{t("form.submit")}<Icon name="arrowRight" /></>}
      </button>
      <p className="form-privacy">{t("form.privacyNotice")}{privacyHref ? <> <a href={privacyHref}>{t("form.privacyLink")}</a></> : null}</p>
    </form>
  );
}
