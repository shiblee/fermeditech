"use client";
// Rental request on the product page (spec §12): dates with a live yes/no availability check,
// delivery or pick-up, contact details. Creates a booking request; the price follows in a quotation.
import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";

type Field = "startsAt" | "endsAt" | "firstName" | "lastName" | "email" | "phone" | "street" | "postalCode" | "city" | "privacy";

export function RentalRequestForm({ productId, productName, labels, locale, privacyHref }: { productId: string; productName: string; labels: Record<string, string>; locale: string; privacyHref?: string }) {
  const t = (k: string) => labels[k] ?? k;
  const today = new Date().toISOString().slice(0, 10);
  const [v, setV] = useState<Record<string, string>>({ deliveryMethod: "DELIVERY" });
  const [privacy, setPrivacy] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [availability, setAvailability] = useState<"unknown" | "checking" | "yes" | "no">("unknown");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [reference, setReference] = useState<string | null>(null);
  const startedAt = useRef(Date.now());
  const summaryRef = useRef<HTMLDivElement>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const set = (k: string, value: string) => setV((x) => ({ ...x, [k]: value }));
  const delivery = v.deliveryMethod === "DELIVERY";

  useEffect(() => { if (state === "done") doneRef.current?.focus(); }, [state]);
  useEffect(() => {
    if (!v.startsAt || !v.endsAt || v.endsAt < v.startsAt || v.startsAt < today) { setAvailability("unknown"); return; }
    setAvailability("checking");
    const h = setTimeout(() => {
      fetch(`/api/public/rentals/availability?productId=${productId}&from=${v.startsAt}&to=${v.endsAt}`)
        .then((r) => (r.ok ? r.json() : null)).then((d) => setAvailability(d ? (d.available ? "yes" : "no") : "unknown")).catch(() => setAvailability("unknown"));
    }, 300);
    return () => clearTimeout(h);
  }, [v.startsAt, v.endsAt, productId, today]);

  const validate = () => {
    const e: Partial<Record<Field, string>> = {};
    if (!v.startsAt || v.startsAt < today) e.startsAt = t("rent.errorStart");
    if (!v.endsAt || (v.startsAt && v.endsAt < v.startsAt)) e.endsAt = t("rent.errorEnd");
    for (const k of ["firstName", "lastName"] as Field[]) if (!(v[k] ?? "").trim()) e[k] = t("svc.errorRequired");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((v.email ?? "").trim())) e.email = t("form.errorEmail");
    if ((v.phone ?? "").replace(/\D/g, "").length < 6) e.phone = t("svc.errorPhone");
    if (delivery) for (const k of ["street", "postalCode", "city"] as Field[]) if (!(v[k] ?? "").trim()) e[k] = t("svc.errorRequired");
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
      const res = await fetch("/api/public/rentals", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ productId, locale, privacyAck: true, website: honeypot, startedAt: startedAt.current, notes: v.notes ?? "", organization: v.organization ?? "",
          startsAt: v.startsAt, endsAt: v.endsAt, deliveryMethod: v.deliveryMethod, firstName: v.firstName, lastName: v.lastName, email: v.email, phone: v.phone,
          street: delivery ? v.street : "", postalCode: delivery ? v.postalCode : "", city: delivery ? v.city : "" }),
      });
      if (res.status === 400) {
        const d = await res.json();
        const server: Partial<Record<Field, string>> = {};
        for (const x of d.error?.details ?? []) server[(x.path === "privacyAck" ? "privacy" : x.path) as Field] = x.message;
        setErrors(Object.keys(server).length ? server : { startsAt: d.error?.message ?? t("form.errorGeneric") });
        setState("idle");
        requestAnimationFrame(() => summaryRef.current?.focus());
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      setReference((await res.json()).reference);
      setState("done");
      window.dispatchEvent(new CustomEvent("ft:track", { detail: { type: "form_submit", label: "rental" } }));
    } catch {
      setState("error");
      requestAnimationFrame(() => summaryRef.current?.focus());
    }
  };

  const field = (name: Field | "organization" | "notes", label: string, o: { type?: string; required?: boolean; autoComplete?: string; wide?: boolean; min?: string; multiline?: boolean } = {}) => {
    const id = `rr-${name}`;
    const err = errors[name as Field];
    const common = { id, name, value: v[name] ?? "", required: o.required, autoComplete: o.autoComplete, "aria-invalid": err ? true : undefined, "aria-describedby": err ? `${id}-err` : undefined,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(name, e.target.value) };
    return (
      <div className={`form-field${o.wide ? " form-field-wide" : ""}`}>
        <label htmlFor={id}>{label} <span className="form-req">({o.required ? t("form.required") : t("form.optional")})</span></label>
        {o.multiline ? <textarea {...common} rows={3} maxLength={2000} /> : <input {...common} type={o.type ?? "text"} min={o.min} maxLength={200} />}
        {err ? <p className="form-error" id={`${id}-err`}><Icon name="alert" />{err}</p> : null}
      </div>
    );
  };

  if (state === "done") {
    return (
      <div className="form-card form-success" tabIndex={-1} ref={doneRef} role="status">
        <span className="icon-circle"><Icon name="check" /></span>
        <h2>{t("rent.successTitle")}</h2>
        <p>{reference ? t("rent.successText").replace("{ref}", reference) : t("form.successNoRef")}</p>
      </div>
    );
  }
  const errorList = Object.entries(errors) as [Field, string][];
  return (
    <form className="form-card" onSubmit={submit} noValidate aria-labelledby="rr-title">
      <h2 id="rr-title">{t("rent.title").replace("{name}", productName)}</h2>
      <p className="form-intro">{t("rent.intro")}</p>
      <div ref={summaryRef} tabIndex={-1} aria-live="assertive">
        {errorList.length ? (
          <div className="form-summary" role="alert"><strong>{t("form.errorSummary")}</strong><ul>{errorList.map(([k, m]) => <li key={k}><a href={`#rr-${k}`}>{m}</a></li>)}</ul></div>
        ) : state === "error" ? <div className="form-summary" role="alert"><strong>{t("form.errorGeneric")}</strong></div> : null}
      </div>
      <fieldset className="form-fieldset">
        <legend>{t("rent.period")}</legend>
        <div className="form-grid">
          {field("startsAt", t("rent.from"), { type: "date", required: true, min: today })}
          {field("endsAt", t("rent.to"), { type: "date", required: true, min: v.startsAt || today })}
        </div>
        <p className={`availability-note is-${availability}`} role="status" aria-live="polite">
          {availability === "checking" ? t("rent.checking") : availability === "yes" ? <><Icon name="check" />{t("rent.available")}</> : availability === "no" ? <><Icon name="alert" />{t("rent.unavailable")}</> : t("rent.pickDates")}
        </p>
      </fieldset>
      <fieldset className="form-fieldset">
        <legend>{t("rent.delivery")}</legend>
        <div className="choice-row">
          {["DELIVERY", "PICKUP"].map((m) => (
            <label key={m} className={`choice${v.deliveryMethod === m ? " is-selected" : ""}`}><input type="radio" name="deliveryMethod" value={m} checked={v.deliveryMethod === m} onChange={() => set("deliveryMethod", m)} /><span>{t(`rent.opt.${m.toLowerCase()}`)}</span></label>
          ))}
        </div>
        {delivery ? (
          <div className="form-grid">
            {field("street", t("svc.street"), { required: true, autoComplete: "street-address", wide: true })}
            {field("postalCode", t("form.postalCode"), { required: true, autoComplete: "postal-code" })}
            {field("city", t("svc.city"), { required: true, autoComplete: "address-level2" })}
          </div>
        ) : null}
      </fieldset>
      <fieldset className="form-fieldset">
        <legend>{t("svc.contactHeading")}</legend>
        <div className="form-grid">
          {field("firstName", t("form.firstName"), { required: true, autoComplete: "given-name" })}
          {field("lastName", t("form.lastName"), { required: true, autoComplete: "family-name" })}
          {field("email", t("form.email"), { type: "email", required: true, autoComplete: "email" })}
          {field("phone", t("form.phone"), { type: "tel", required: true, autoComplete: "tel" })}
          {field("organization", t("form.organization"), { autoComplete: "organization", wide: true })}
          {field("notes", t("rent.notes"), { multiline: true, wide: true })}
        </div>
      </fieldset>
      <div className="hp" aria-hidden="true"><label htmlFor="rr-website">Website</label><input id="rr-website" name="website" type="text" tabIndex={-1} autoComplete="off" /></div>
      <div className="form-field form-field-wide">
        <label className="form-check" htmlFor="rr-privacy">
          <input id="rr-privacy" type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} aria-invalid={errors.privacy ? true : undefined} />
          <span>{t("form.privacy")} {privacyHref ? <a href={privacyHref}>{t("form.privacyLink")}</a> : null}</span>
        </label>
        {errors.privacy ? <p className="form-error"><Icon name="alert" />{errors.privacy}</p> : null}
      </div>
      <button type="submit" className="btn btn-primary btn-submit" disabled={state === "sending"}>{state === "sending" ? t("form.sending") : <>{t("rent.submit")}<Icon name="arrowRight" /></>}</button>
    </form>
  );
}
