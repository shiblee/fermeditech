"use client";
// Public service / breakdown request form (spec §10–11). Same accessibility pattern as the inquiry form:
// visible labels, linked error summary, inline errors, honeypot + minimum fill time. The privacy statement is
// linked in the site footer; no consent checkbox is needed to handle a service request.
import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";
import { postForm, refusalMessage } from "@/lib/post-form";

type Field = "name" | "email" | "phone" | "organization" | "street" | "postalCode" | "city" | "manufacturerName" | "modelName" | "serialNumber" | "issueDescription" | "preferredDate";
const ISSUE_MAX = 2000;
const TYPES = ["MAINTENANCE", "REPAIR", "BREAKDOWN", "INSPECTION", "INSTALLATION"] as const;

export function ServiceRequestForm({ labels, locale, defaultType, showTypeChoice, emergencyPhone, emergencyHref, title, intro }: {
  labels: Record<string, string>; locale: string; defaultType: string; showTypeChoice: boolean;
  emergencyPhone?: string; emergencyHref?: string; title?: string; intro?: string;
}) {
  const t = (k: string) => labels[k] ?? k;
  // Fallback until the "at least 5 characters" text exists in this database's translations.
  const minFive = () => labels["svc.errorIssueShort"] ?? (locale === "nl" ? "Vul minimaal 5 tekens in." : "Enter at least 5 characters.");
  const [type, setType] = useState(defaultType);
  const [values, setValues] = useState<Partial<Record<Field, string>>>({});
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [errorText, setErrorText] = useState("");
  const [reference, setReference] = useState<string | null>(null);
  const startedAt = useRef(Date.now());
  const summaryRef = useRef<HTMLDivElement>(null);
  // Errors are shown under each field (no combined list); focus moves to the first field with a problem.
  const focusFirst = (e: Partial<Record<string, string>>) => { const first = Object.keys(e)[0]; if (first) requestAnimationFrame(() => { const el = document.getElementById(`sr-${first}`); el?.focus(); el?.scrollIntoView({ block: "center" }); }); };
  const doneRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state === "done") doneRef.current?.focus(); }, [state]);

  const v = (k: Field) => (values[k] ?? "").trim();
  const validate = () => {
    const e: Partial<Record<Field, string>> = {};
    for (const k of ["name", "street", "postalCode", "city"] as Field[]) if (!v(k)) e[k] = t("svc.errorRequired");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v("email"))) e.email = t("form.errorEmail");
    if (v("phone").replace(/\D/g, "").length < 6) e.phone = t("svc.errorPhone");
    if (!v("issueDescription")) e.issueDescription = t("svc.errorRequired");
    else if (v("issueDescription").length < 5) e.issueDescription = minFive();
    return e;
  };

  const submit = async (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) { focusFirst(e); return; }
    setState("sending");
    setErrorText("");
    const honeypot = (ev.currentTarget.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
    try {
      const res = await postForm("/api/public/service-requests", {
          type, locale, website: honeypot, startedAt: startedAt.current,
          name: v("name"), email: v("email"), phone: v("phone"), organization: v("organization"),
          street: v("street"), postalCode: v("postalCode"), city: v("city"),
          manufacturerName: v("manufacturerName"), modelName: v("modelName"), serialNumber: v("serialNumber"),
          issueDescription: v("issueDescription"), preferredDate: type === "BREAKDOWN" ? "" : v("preferredDate"),
      });
      const refused = await refusalMessage(res);
      if (refused) { setErrorText(refused); throw new Error("429"); }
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
    const id = `sr-${name}`;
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
            <textarea {...common} rows={5} maxLength={ISSUE_MAX} />
            <span className="form-count" aria-hidden="true">{(values[name] ?? "").length} / {ISSUE_MAX}</span>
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
        <h2>{t("svc.successTitle")}</h2>
        <p>{reference ? t("svc.successText").replace("{ref}", reference) : t("form.successNoRef")}</p>
        <button type="button" className="btn btn-secondary" onClick={() => { startedAt.current = Date.now(); setState("idle"); }}>{t("form.another")}</button>
      </div>
    );
  }

  return (
    <form className="form-card" onSubmit={submit} noValidate aria-labelledby={title ? "sr-title" : undefined}>
      {title ? <h2 id="sr-title">{title}</h2> : null}
      {intro ? <p className="form-intro">{intro}</p> : null}
      {emergencyPhone ? (
        <p className={`form-emergency${type === "BREAKDOWN" ? " is-strong" : ""}`}><Icon name="phone" />{type === "BREAKDOWN" ? t("svc.breakdownWarning") : t("form.emergencyNote")} <a href={emergencyHref}>{emergencyPhone}</a></p>
      ) : null}
      <div ref={summaryRef} tabIndex={-1} aria-live="assertive">
        {state === "error" ? <div className="form-summary" role="alert"><strong>{errorText || t("form.errorGeneric")}</strong></div> : null}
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
          {field("name", t("form.name"), { required: true, autoComplete: "name", max: 160, wide: true })}
          {field("email", t("form.email"), { type: "email", required: true, autoComplete: "email" })}
          {field("phone", t("form.phone"), { type: "tel", required: true, autoComplete: "tel", max: 40 })}
          {field("organization", t("form.organization"), { autoComplete: "organization", wide: true })}
        </div>
      </fieldset>

      <div className="hp" aria-hidden="true">
        <label htmlFor="sr-website">Website</label>
        <input id="sr-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
      </div>
      <button type="submit" className="btn btn-primary btn-submit" disabled={state === "sending"}>
        {state === "sending" ? t("form.sending") : <>{t("svc.submit")}<Icon name="arrowRight" /></>}
      </button>
    </form>
  );
}
