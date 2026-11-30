"use client";
// Accessible inquiry form (spec §23): visible labels, error summary with links, inline errors,
// privacy acknowledgement, honeypot + minimum fill time against spam. No third-party scripts.
import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";

type Field = "firstName" | "lastName" | "email" | "phone" | "organization" | "address" | "postalCode" | "subject" | "message" | "privacy";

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
  const [privacy, setPrivacy] = useState(false);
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
    if (!privacy) e.privacy = t("form.errorPrivacy");
    return e;
  };

  const submit = async (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      requestAnimationFrame(() => summaryRef.current?.focus());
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
          type, ...(productId ? { productId } : {}), locale, source: location.pathname, privacyAck: true, website: honeypot, startedAt: startedAt.current,
          firstName: values.firstName ?? "", lastName: values.lastName ?? "", email: values.email ?? "", phone: values.phone ?? "",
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
      setPrivacy(false);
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
        {opts.multiline ? <textarea {...common} rows={6} maxLength={2000} /> : <input {...common} type={opts.type ?? "text"} maxLength={name === "postalCode" ? 12 : 200} />}
        {err ? <p className="form-error" id={`${id}-err`}><Icon name="alert" />{err}</p> : null}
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

  const errorList = Object.entries(errors) as [Field, string][];
  return (
    <form className="form-card" onSubmit={submit} noValidate aria-labelledby={title ? "cf-title" : undefined}>
      {title ? <h2 id="cf-title">{title}</h2> : null}
      {intro ? <p className="form-intro">{intro}</p> : null}
      {emergencyPhone ? (
        <p className="form-emergency"><Icon name="phone" />{t("form.emergencyNote")} <a href={emergencyHref}>{emergencyPhone}</a></p>
      ) : null}
      <div ref={summaryRef} tabIndex={-1} aria-live="assertive">
        {errorList.length ? (
          <div className="form-summary" role="alert">
            <strong>{t("form.errorSummary")}</strong>
            <ul>{errorList.map(([k, v]) => <li key={k}><a href={`#cf-${k}`}>{v}</a></li>)}</ul>
          </div>
        ) : state === "error" ? (
          <div className="form-summary" role="alert"><strong>{t("form.errorGeneric")}</strong></div>
        ) : null}
      </div>
      <div className="form-grid">
        {field("firstName", t("form.firstName"), { autoComplete: "given-name" })}
        {field("lastName", t("form.lastName"), { autoComplete: "family-name" })}
        {field("email", t("form.email"), { type: "email", required: true, autoComplete: "email" })}
        {field("phone", t("form.phone"), { type: "tel", autoComplete: "tel" })}
        {field("organization", t("form.organization"), { autoComplete: "organization", wide: true })}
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
      <div className="form-field form-field-wide">
        <label className="form-check" htmlFor="cf-privacy">
          <input id="cf-privacy" type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} aria-invalid={errors.privacy ? true : undefined} aria-describedby={errors.privacy ? "cf-privacy-err" : undefined} />
          <span>{t("form.privacy")} {privacyHref ? <a href={privacyHref}>{t("form.privacyLink")}</a> : null}</span>
        </label>
        {errors.privacy ? <p className="form-error" id="cf-privacy-err"><Icon name="alert" />{errors.privacy}</p> : null}
      </div>
      <button type="submit" className="btn btn-primary btn-submit" disabled={state === "sending"}>
        {state === "sending" ? t("form.sending") : <>{t("form.submit")}<Icon name="arrowRight" /></>}
      </button>
    </form>
  );
}
