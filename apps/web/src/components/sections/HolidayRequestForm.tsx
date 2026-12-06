"use client";
// Holiday oxygen request (spec §13). Same form as the maintenance/repair and breakdown pages (ServiceRequestForm):
// device, contact details, linked error summary, honeypot + minimum fill time, no consent checkbox (the
// privacy policy is linked). Instead of an address it asks the departure and return dates.
import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { csrfHeaders } from "@/lib/post-form";

type Field = "name" | "email" | "phone" | "organization" | "travelFrom" | "travelTo" | "manufacturerName" | "modelName" | "serialNumber" | "notes";
const NOTES_MAX = 2000;

export function HolidayRequestForm({ labels, locale, privacyHref, title, intro }: { labels: Record<string, string>; locale: string; privacyHref?: string; holidayPhone?: string; title?: string; intro?: string }) {
  const t = (k: string) => labels[k] ?? k;
  // Fallback until the "at least 5 characters" text exists in this database's translations.
  const minFive = () => labels["svc.errorTextShort"] ?? (locale === "nl" ? "Vul minimaal 5 tekens in." : "Enter at least 5 characters.");
  const today = new Date().toISOString().slice(0, 10);
  const [values, setValues] = useState<Partial<Record<Field, string>>>({});
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [reference, setReference] = useState<string | null>(null);
  const startedAt = useRef(Date.now());
  const summaryRef = useRef<HTMLDivElement>(null);
  // Errors are shown under each field (no combined list); focus moves to the first field with a problem.
  const focusFirst = (e: Partial<Record<string, string>>) => { const first = Object.keys(e)[0]; if (first) requestAnimationFrame(() => { const el = document.getElementById(`hr-${first}`); el?.focus(); el?.scrollIntoView({ block: "center" }); }); };
  const doneRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state === "done") doneRef.current?.focus(); }, [state]);

  const v = (k: Field) => (values[k] ?? "").trim();
  const validate = () => {
    const e: Partial<Record<Field, string>> = {};
    if (!v("notes")) e.notes = t("svc.errorRequired");
    else if (v("notes").length < 5) e.notes = minFive();
    if (!v("name")) e.name = t("svc.errorRequired");
    if (!v("travelFrom") || v("travelFrom") < today) e.travelFrom = t("hol.errorDates");
    else if (!v("travelTo") || v("travelTo") < v("travelFrom")) e.travelTo = t("hol.errorDates");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v("email"))) e.email = t("form.errorEmail");
    if (v("phone").replace(/\D/g, "").length < 6) e.phone = t("svc.errorPhone");
    return e;
  };

  const submit = async (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) { focusFirst(e); return; }
    setState("sending");
    const honeypot = (ev.currentTarget.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
    // The holiday request keeps the device as one line ("Make Model · SN 123").
    const device = [[v("manufacturerName"), v("modelName")].filter(Boolean).join(" "), v("serialNumber") ? `SN ${v("serialNumber")}` : ""].filter(Boolean).join(" · ");
    try {
      const res = await fetch("/api/public/holiday", {
        method: "POST", headers: { "content-type": "application/json", ...csrfHeaders() },
        body: JSON.stringify({
          travelFrom: v("travelFrom"), travelTo: v("travelTo"),
          existingDevice: device, notes: v("notes"), name: v("name"), email: v("email"), phone: v("phone"), organization: v("organization"),
          locale, website: honeypot, startedAt: startedAt.current,
        }),
      });
      if (res.status === 400) {
        const data = await res.json();
        const server: Partial<Record<Field, string>> = {};
        for (const d of data.error?.details ?? []) server[d.path as Field] = d.message;
        setErrors(server);
        setState("idle");
        focusFirst(server);
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      setReference((await res.json()).reference);
      setState("done");
      setValues({});
    } catch {
      setState("error");
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
  };

  const field = (name: Field, label: string, o: { type?: string; required?: boolean; autoComplete?: string; multiline?: boolean; wide?: boolean; hint?: string; max?: number; min?: string } = {}) => {
    const id = `hr-${name}`;
    const err = errors[name];
    const describedBy = [o.hint ? `${id}-hint` : "", err ? `${id}-err` : ""].filter(Boolean).join(" ") || undefined;
    const common = {
      id, name, value: values[name] ?? "", required: o.required, autoComplete: o.autoComplete, "aria-invalid": err ? true : undefined, "aria-describedby": describedBy,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValues((x) => ({ ...x, [name]: e.target.value })),
    };
    return (
      <div className={`form-field${o.wide ? " form-field-wide" : ""}`}>
        <label htmlFor={id}>{label}{o.required ? <span className="form-req-star" aria-hidden="true"> *</span> : null}</label>
        {o.multiline ? (
          <div className="textarea-wrap">
            <textarea {...common} rows={5} maxLength={NOTES_MAX} />
            <span className="form-count" aria-hidden="true">{(values[name] ?? "").length} / {NOTES_MAX}</span>
          </div>
        ) : <input {...common} type={o.type ?? "text"} maxLength={o.max ?? 200} min={o.min} />}
        {o.hint ? <p className="form-hint" id={`${id}-hint`}>{o.hint}</p> : null}
        {err ? <p className="form-error" id={`${id}-err`}><Icon name="alert" />{err}</p> : null}
      </div>
    );
  };

  if (state === "done") {
    return (
      <div className="form-card form-success" tabIndex={-1} ref={doneRef} role="status">
        <span className="icon-circle"><Icon name="check" /></span>
        <h2>{t("hol.successTitle")}</h2>
        <p>{reference ? t("hol.successText").replace("{ref}", reference) : t("form.successNoRef")}</p>
        <button type="button" className="btn btn-secondary" onClick={() => { startedAt.current = Date.now(); setState("idle"); }}>{t("form.another")}</button>
      </div>
    );
  }

  return (
    <form className="form-card" onSubmit={submit} noValidate aria-labelledby={title ? "hr-title" : undefined}>
      {title ? <h2 id="hr-title">{title}</h2> : null}
      {intro ? <p className="form-intro">{intro}</p> : null}
      <div ref={summaryRef} tabIndex={-1} aria-live="assertive">
        {state === "error" ? <div className="form-summary" role="alert"><strong>{t("form.errorGeneric")}</strong></div> : null}
      </div>

      <fieldset className="form-fieldset">
        <legend>{t("svc.deviceHeading")}</legend>
        <div className="form-grid">
          {field("manufacturerName", t("svc.manufacturer"), { max: 120 })}
          {field("modelName", t("svc.model"), { max: 160 })}
          {field("serialNumber", t("svc.serial"), { hint: t("svc.serialHint"), max: 80 })}
          <div />
          {field("notes", t("hol.notes"), { required: true, multiline: true, wide: true })}
        </div>
      </fieldset>

      <fieldset className="form-fieldset">
        <legend>{t("hol.step2")}</legend>
        <div className="form-grid">
          {field("travelFrom", t("hol.from"), { type: "date", required: true, min: today })}
          {field("travelTo", t("hol.to"), { type: "date", required: true, min: v("travelFrom") || today })}
        </div>
      </fieldset>

      <fieldset className="form-fieldset">
        <legend>{t("svc.contactHeading")}</legend>
        <div className="form-grid">
          {field("name", t("form.name"), { required: true, autoComplete: "name", max: 160, wide: true })}
          {field("email", t("form.email"), { type: "email", required: true, autoComplete: "email" })}
          {field("phone", t("form.phone"), { type: "tel", required: true, autoComplete: "tel", max: 40 })}
          {field("organization", t("form.organization"), { autoComplete: "organization", wide: true })}
        </div>
      </fieldset>

      <div className="hp" aria-hidden="true">
        <label htmlFor="hr-website">Website</label>
        <input id="hr-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <button type="submit" className="btn btn-primary btn-submit" disabled={state === "sending"}>
        {state === "sending" ? t("form.sending") : <>{t("hol.submit")}<Icon name="arrowRight" /></>}
      </button>
      {privacyHref ? <p className="form-hint" style={{ marginTop: 16 }}>{t("form.privacyNotice")} <a href={privacyHref}>{t("form.privacyLink")}</a></p> : null}
    </form>
  );
}
