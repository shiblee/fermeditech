"use client";
// Public service / breakdown request form (spec §10–11). Same accessibility pattern as the inquiry form:
// visible labels, linked error summary, inline errors, privacy acknowledgement, honeypot + minimum fill time.
import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";

type Field = "firstName" | "lastName" | "email" | "phone" | "organization" | "street" | "postalCode" | "city" | "manufacturerName" | "modelName" | "serialNumber" | "issueDescription" | "preferredDate" | "privacy";
const TYPES = ["MAINTENANCE", "REPAIR", "BREAKDOWN", "INSPECTION", "INSTALLATION"] as const;

export function ServiceRequestForm({ labels, locale, defaultType, showTypeChoice, privacyHref, emergencyPhone, emergencyHref, title, intro }: {
  labels: Record<string, string>; locale: string; defaultType: string; showTypeChoice: boolean; privacyHref?: string;
  emergencyPhone?: string; emergencyHref?: string; title?: string; intro?: string;
}) {
  const t = (k: string) => labels[k] ?? k;
  const [type, setType] = useState(defaultType);
  const [values, setValues] = useState<Partial<Record<Field, string>>>({});
  const [privacy, setPrivacy] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [reference, setReference] = useState<string | null>(null);
  const startedAt = useRef(Date.now());
  const summaryRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state === "done") doneRef.current?.focus(); }, [state]);

  const v = (k: Field) => (values[k] ?? "").trim();
  const validate = () => {
    const e: Partial<Record<Field, string>> = {};
    for (const k of ["firstName", "lastName", "street", "postalCode", "city"] as Field[]) if (!v(k)) e[k] = t("svc.errorRequired");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v("email"))) e.email = t("form.errorEmail");
    if (v("phone").replace(/\D/g, "").length < 6) e.phone = t("svc.errorPhone");
    if (v("issueDescription").length < 5) e.issueDescription = t("svc.errorRequired");
    if (!privacy) e.privacy = t("form.errorPrivacy");
    return e;
  };

  const submit = async (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) { requestAnimationFrame(() => summaryRef.current?.focus()); return; }
    setState("sending");
    const honeypot = (ev.currentTarget.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
    try {
      const res = await fetch("/api/public/service-requests", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          type, locale, privacyAck: true, website: honeypot, startedAt: startedAt.current,
          firstName: v("firstName"), lastName: v("lastName"), email: v("email"), phone: v("phone"), organization: v("organization"),
          street: v("street"), postalCode: v("postalCode"), city: v("city"),
          manufacturerName: v("manufacturerName"), modelName: v("modelName"), serialNumber: v("serialNumber"),
          issueDescription: v("issueDescription"), preferredDate: type === "BREAKDOWN" ? "" : v("preferredDate"),
        }),
      });
      if (res.status === 400) {
        const data = await res.json();
        const server: Partial<Record<Field, string>> = {};
        for (const d of data.error?.details ?? []) server[(d.path === "privacyAck" ? "privacy" : d.path) as Field] = d.message;
        setErrors(server);
        setState("idle");
        requestAnimationFrame(() => summaryRef.current?.focus());
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      setReference((await res.json()).reference);
      setState("done");
      window.dispatchEvent(new CustomEvent("ft:track", { detail: { type: "form_submit", label: "service" } }));
      setValues({});
      setPrivacy(false);
    } catch {
      setState("error");
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
  };

  const field = (name: Field, label: string, o: { type?: string; required?: boolean; autoComplete?: string; multiline?: boolean; wide?: boolean; hint?: string; max?: number; min?: string } = {}) => {
    const id = `sr-${name}`;
    const err = errors[name];
    const describedBy = [o.hint ? `${id}-hint` : "", err ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;
    const common = {
      id, name, value: values[name] ?? "", required: o.required, autoComplete: o.autoComplete, "aria-invalid": err ? true : undefined, "aria-describedby": describedBy,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValues((x) => ({ ...x, [name]: e.target.value })),
    };
    return (
      <div className={`form-field${o.wide ? " form-field-wide" : ""}`}>
        <label htmlFor={id}>{label} <span className="form-req">({o.required ? t("form.required") : t("form.optional")})</span></label>
        {o.multiline ? <textarea {...common} rows={5} maxLength={3000} /> : <input {...common} type={o.type ?? "text"} maxLength={o.max ?? 200} min={o.min} />}
        {o.hint ? <p className="form-hint" id={`${id}-hint`}>{o.hint}</p> : null}
        {err ? <p className="form-error" id={`${id}-err`}><Icon name="alert" />{err}</p> : null}
      </div>
    );
  };

  if (state === "done") {
    return (
      <div className="form-card form-success" tabIndex={-1} ref={doneRef} role="status">
        <span className="icon-circle"><Icon name="check" /></span>
        <h2>{t("svc.successTitle")}</h2>
        <p>{reference ? t("svc.successText").replace("{ref}", reference) : t("form.successNoRef")}</p>
        <button type="button" className="btn btn-secondary" onClick={() => { startedAt.current = Date.now(); setState("idle"); }}>{t("form.another")}</button>
      </div>
    );
  }

  const errorList = Object.entries(errors) as [Field, string][];
  return (
    <form className="form-card" onSubmit={submit} noValidate aria-labelledby={title ? "sr-title" : undefined}>
      {title ? <h2 id="sr-title">{title}</h2> : null}
      {intro ? <p className="form-intro">{intro}</p> : null}
      {emergencyPhone ? (
        <p className={`form-emergency${type === "BREAKDOWN" ? " is-strong" : ""}`}><Icon name="phone" />{type === "BREAKDOWN" ? t("svc.breakdownWarning") : t("form.emergencyNote")} <a href={emergencyHref}>{emergencyPhone}</a></p>
      ) : null}
      <div ref={summaryRef} tabIndex={-1} aria-live="assertive">
        {errorList.length ? (
          <div className="form-summary" role="alert">
            <strong>{t("form.errorSummary")}</strong>
            <ul>{errorList.map(([k, msg]) => <li key={k}><a href={`#sr-${k}`}>{msg}</a></li>)}</ul>
          </div>
        ) : state === "error" ? <div className="form-summary" role="alert"><strong>{t("form.errorGeneric")}</strong></div> : null}
      </div>

      {showTypeChoice ? (
        <fieldset className="form-fieldset">
          <legend>{t("svc.type")}</legend>
          <div className="choice-row">
            {TYPES.map((x) => (
              <label key={x} className={`choice${type === x ? " is-selected" : ""}`}>
                <input type="radio" name="type" value={x} checked={type === x} onChange={() => setType(x)} />
                <span>{t(`svc.type.${x}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      <fieldset className="form-fieldset">
        <legend>{t("svc.deviceHeading")}</legend>
        <div className="form-grid">
          {field("manufacturerName", t("svc.manufacturer"), { max: 120 })}
          {field("modelName", t("svc.model"), { max: 160 })}
          {field("serialNumber", t("svc.serial"), { hint: t("svc.serialHint"), max: 80 })}
          {type !== "BREAKDOWN" ? field("preferredDate", t("svc.preferredDate"), { type: "date", min: new Date().toISOString().slice(0, 10) }) : <div />}
          {field("issueDescription", t("svc.issue"), { required: true, multiline: true, wide: true })}
        </div>
      </fieldset>

      <fieldset className="form-fieldset">
        <legend>{t("svc.whereHeading")}</legend>
        <div className="form-grid">
          {field("street", t("svc.street"), { required: true, autoComplete: "street-address", wide: true })}
          {field("postalCode", t("form.postalCode"), { required: true, autoComplete: "postal-code", max: 12 })}
          {field("city", t("svc.city"), { required: true, autoComplete: "address-level2", max: 80 })}
        </div>
      </fieldset>

      <fieldset className="form-fieldset">
        <legend>{t("svc.contactHeading")}</legend>
        <div className="form-grid">
          {field("firstName", t("form.firstName"), { required: true, autoComplete: "given-name" })}
          {field("lastName", t("form.lastName"), { required: true, autoComplete: "family-name" })}
          {field("email", t("form.email"), { type: "email", required: true, autoComplete: "email" })}
          {field("phone", t("form.phone"), { type: "tel", required: true, autoComplete: "tel", max: 40 })}
          {field("organization", t("form.organization"), { autoComplete: "organization", wide: true })}
        </div>
      </fieldset>

      <div className="hp" aria-hidden="true">
        <label htmlFor="sr-website">Website</label>
        <input id="sr-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <div className="form-field form-field-wide">
        <label className="form-check" htmlFor="sr-privacy">
          <input id="sr-privacy" type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} aria-invalid={errors.privacy ? true : undefined} aria-describedby={errors.privacy ? "sr-privacy-err" : undefined} />
          <span>{t("form.privacy")} {privacyHref ? <a href={privacyHref}>{t("form.privacyLink")}</a> : null}</span>
        </label>
        {errors.privacy ? <p className="form-error" id="sr-privacy-err"><Icon name="alert" />{errors.privacy}</p> : null}
      </div>
      <button type="submit" className="btn btn-primary btn-submit" disabled={state === "sending"}>
        {state === "sending" ? t("form.sending") : <>{t("svc.submit")}<Icon name="arrowRight" /></>}
      </button>
      <p className="form-hint" style={{ marginTop: 16 }}><a href="/portal/login">{t("svc.portalHint")}</a></p>
    </form>
  );
}
