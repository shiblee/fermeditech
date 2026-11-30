"use client";
// Holiday oxygen request (spec §13): five steps with per-step validation, coverage and lead-time hints,
// explicit consent for health data, and a review step. Focus moves to each step's heading for screen readers.
import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";

const COUNTRIES = ["NL", "BE", "DE", "FR", "LU", "ES", "PT", "IT", "AT", "CH", "GB", "IE", "DK", "SE", "NO", "FI", "PL", "CZ", "HU", "HR", "SI", "GR", "CY", "MT", "TR", "MA", "EG", "US", "CA", "AW", "CW", "SX", "BQ", "SR"];
const EQUIPMENT = ["STATIONARY_CONCENTRATOR", "PORTABLE_CONCENTRATOR", "CYLINDERS", "LIQUID_OXYGEN", "OTHER"] as const;
const ACCOMMODATION = ["HOTEL", "HOLIDAY_HOME", "CAMPSITE", "CRUISE", "FAMILY", "OTHER"] as const;
interface Destination { country: string; region: string | null; isCovered: boolean; leadTimeDays: number | null; note: string }

export function HolidayRequestForm({ labels, locale, privacyHref, holidayPhone, title, intro }: { labels: Record<string, string>; locale: string; privacyHref?: string; holidayPhone?: string; title?: string; intro?: string }) {
  const t = (k: string, vars?: Record<string, string | number>) => Object.entries(vars ?? {}).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), labels[k] ?? k);
  const countryName = (c: string) => new Intl.DisplayNames([locale], { type: "region" }).of(c) ?? c;
  const today = new Date().toISOString().slice(0, 10);
  const [step, setStep] = useState(1);
  const [v, setV] = useState<Record<string, string>>({ destinationCountry: "NL", accommodationType: "HOTEL" });
  const [isFlying, setFlying] = useState(false);
  const [equipment, setEquipment] = useState<Record<string, number>>({});
  const [checks, setChecks] = useState({ hcp: false, health: false, privacy: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [reference, setReference] = useState<string | null>(null);
  const startedAt = useRef(Date.now());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  const set = (k: string, value: string) => setV((x) => ({ ...x, [k]: value }));

  useEffect(() => { fetch(`/api/public/holiday/destinations?locale=${locale}`).then((r) => r.json()).then((d) => setDestinations(d.items)).catch(() => {}); }, [locale]);
  useEffect(() => { if (first.current) { first.current = false; return; } headingRef.current?.focus(); }, [step, state]);

  const dest = destinations.find((d) => d.country === v.destinationCountry && v.destinationRegion && d.region?.toLowerCase() === v.destinationRegion.toLowerCase()) ?? destinations.find((d) => d.country === v.destinationCountry && !d.region);
  const regions = destinations.filter((d) => d.country === v.destinationCountry && d.region);
  const daysAhead = v.travelFrom ? Math.floor((Date.parse(v.travelFrom) - Date.now()) / 86_400_000) : null;

  const validate = (s: number) => {
    const e: Record<string, string> = {};
    const req = (k: string) => { if (!(v[k] ?? "").trim()) e[k] = t("hol.errorRequired"); };
    if (s === 1) {
      req("destinationCity");
      if (!v.travelFrom || !v.travelTo || v.travelFrom < today || v.travelTo < v.travelFrom) e.travelTo = t("hol.errorDates");
    }
    if (s === 2) req("street");
    if (s === 3) {
      if (!Object.values(equipment).some((n) => n > 0)) e.equipment = t("hol.errorEquipment");
      if (!checks.hcp) e.hcp = t("hol.errorRequired");
      if (!checks.health) e.health = t("hol.errorRequired");
    }
    if (s === 4) {
      req("firstName"); req("lastName");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((v.email ?? "").trim())) e.email = t("form.errorEmail");
      if ((v.phone ?? "").replace(/\D/g, "").length < 6) e.phone = t("svc.errorPhone");
      if (!checks.privacy) e.privacy = t("form.errorPrivacy");
    }
    return e;
  };
  const next = () => {
    const e = validate(step);
    setErrors(e);
    if (!Object.keys(e).length) setStep(step + 1);
  };

  const submit = async (ev: React.FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (step < 5) { next(); return; }
    setState("sending");
    const honeypot = (ev.currentTarget.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
    try {
      const res = await fetch("/api/public/holiday", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({
          destinationCountry: v.destinationCountry, destinationRegion: v.destinationRegion ?? "", destinationCity: v.destinationCity, accommodationName: v.accommodationName ?? "",
          street: v.street, postalCode: v.postalCode ?? "", accommodationPhone: v.accommodationPhone ?? "", accommodationType: v.accommodationType,
          travelFrom: v.travelFrom, travelTo: v.travelTo, arrivalTime: v.arrivalTime ?? "", departureTime: v.departureTime ?? "", isFlying,
          equipment: Object.entries(equipment).filter(([, n]) => n > 0).map(([type, quantity]) => ({ type, quantity, note: "" })),
          flowRate: v.flowRate ?? "", existingDevice: v.existingDevice ?? "", hcpConfirmed: checks.hcp, healthDataConsent: checks.health, notes: v.notes ?? "",
          firstName: v.firstName, lastName: v.lastName, email: v.email, phone: v.phone, locale, privacyAck: checks.privacy, website: honeypot, startedAt: startedAt.current,
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setReference((await res.json()).reference);
      setState("done");
      window.dispatchEvent(new CustomEvent("ft:track", { detail: { type: "form_submit", label: "holiday" } }));
    } catch {
      setState("error");
    }
  };

  const input = (name: string, label: string, o: { type?: string; required?: boolean; autoComplete?: string; min?: string; wide?: boolean; list?: string } = {}) => (
    <div className={`form-field${o.wide ? " form-field-wide" : ""}`}>
      <label htmlFor={`hr-${name}`}>{label} <span className="form-req">({o.required ? t("form.required") : t("form.optional")})</span></label>
      <input id={`hr-${name}`} name={name} type={o.type ?? "text"} value={v[name] ?? ""} min={o.min} list={o.list} autoComplete={o.autoComplete} maxLength={200}
        aria-invalid={errors[name] ? true : undefined} aria-describedby={errors[name] ? `hr-${name}-err` : undefined} onChange={(e) => set(name, e.target.value)} />
      {errors[name] ? <p className="form-error" id={`hr-${name}-err`}><Icon name="alert" />{errors[name]}</p> : null}
    </div>
  );
  const check = (key: keyof typeof checks, label: string, err?: string) => (
    <div className="form-field form-field-wide">
      <label className="form-check" htmlFor={`hr-c-${key}`}>
        <input id={`hr-c-${key}`} type="checkbox" checked={checks[key]} onChange={(e) => setChecks({ ...checks, [key]: e.target.checked })} aria-invalid={err ? true : undefined} />
        <span>{label}</span>
      </label>
      {err ? <p className="form-error"><Icon name="alert" />{err}</p> : null}
    </div>
  );

  if (state === "done") {
    return (
      <div className="form-card form-success" role="status">
        <span className="icon-circle"><Icon name="check" /></span>
        <h2 ref={headingRef} tabIndex={-1}>{t("hol.successTitle")}</h2>
        <p>{t("hol.successText", { ref: reference ?? "" })}</p>
      </div>
    );
  }

  const stepTitle = t(`hol.step${step}`);
  return (
    <form className="form-card" onSubmit={submit} noValidate aria-labelledby="hr-title">
      {title ? <h2 id="hr-title">{title}</h2> : null}
      {intro && step === 1 ? <p className="form-intro">{intro}</p> : null}
      <ol className="stepper" aria-label={t("hol.step", { n: step })}>
        {[1, 2, 3, 4, 5].map((n) => <li key={n} className={n === step ? "is-current" : n < step ? "is-done" : ""} aria-current={n === step ? "step" : undefined}><span>{n < step ? "✓" : n}</span><span className="stepper-label">{t(`hol.step${n}`)}</span></li>)}
      </ol>
      <h3 ref={headingRef} tabIndex={-1} className="step-heading">{t("hol.step", { n: step })}: {stepTitle}</h3>
      {state === "error" ? <div className="form-summary" role="alert"><strong>{t("form.errorGeneric")}</strong></div> : null}

      {step === 1 ? (
        <div className="form-grid">
          <div className="form-field">
            <label htmlFor="hr-destinationCountry">{t("hol.country")} <span className="form-req">({t("form.required")})</span></label>
            <select id="hr-destinationCountry" value={v.destinationCountry} onChange={(e) => setV({ ...v, destinationCountry: e.target.value, destinationRegion: "" })}>
              {[...COUNTRIES].sort((a, b) => countryName(a).localeCompare(countryName(b), locale)).map((c) => <option key={c} value={c}>{countryName(c)}</option>)}
            </select>
          </div>
          {regions.length ? (
            <div className="form-field">
              <label htmlFor="hr-destinationRegion">{t("hol.region")} <span className="form-req">({t("form.optional")})</span></label>
              <select id="hr-destinationRegion" value={v.destinationRegion ?? ""} onChange={(e) => set("destinationRegion", e.target.value)}>
                <option value="">—</option>{regions.map((r) => <option key={r.region} value={r.region!}>{r.region}</option>)}
              </select>
            </div>
          ) : <div />}
          {input("destinationCity", t("hol.city"), { required: true, wide: true })}
          <p className={`availability-note form-field-wide is-${dest?.isCovered ? "yes" : "no"}`} role="status">
            <Icon name={dest?.isCovered ? "check" : "info"} />{dest?.isCovered ? `${t("hol.covered")} ${dest.note}` : t("hol.notCovered")}
          </p>
          {input("travelFrom", t("hol.from"), { type: "date", required: true, min: today })}
          {input("travelTo", t("hol.to"), { type: "date", required: true, min: v.travelFrom || today })}
          {dest?.leadTimeDays && daysAhead !== null && daysAhead >= 0 && daysAhead < dest.leadTimeDays ? (
            <p className="availability-note form-field-wide is-no" role="status"><Icon name="alert" />{t("hol.shortNotice", { days: dest.leadTimeDays })}{holidayPhone ? <> <a href={`tel:${holidayPhone.replace(/[^+0-9]/g, "")}`}>{holidayPhone}</a></> : null}</p>
          ) : null}
          {input("arrivalTime", t("hol.arrival"), { type: "time" })}
          {input("departureTime", t("hol.departure"), { type: "time" })}
          <div className="form-field form-field-wide">
            <label className="form-check" htmlFor="hr-flying"><input id="hr-flying" type="checkbox" checked={isFlying} onChange={(e) => setFlying(e.target.checked)} /><span>{t("hol.flying")}</span></label>
            {isFlying ? <p className="form-hint">{t("hol.flyingHint")}</p> : null}
          </div>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="form-grid">
          <div className="form-field form-field-wide">
            <span className="label" id="hr-acc">{t("hol.accommodationType")}</span>
            <div className="choice-row" role="radiogroup" aria-labelledby="hr-acc">
              {ACCOMMODATION.map((a) => <label key={a} className={`choice${v.accommodationType === a ? " is-selected" : ""}`}><input type="radio" name="accommodationType" checked={v.accommodationType === a} onChange={() => set("accommodationType", a)} /><span>{t(`hol.acc.${a}`)}</span></label>)}
            </div>
          </div>
          {input("accommodationName", t("hol.accommodationName"), { wide: true })}
          {input("street", t("hol.street"), { required: true, wide: true, autoComplete: "off" })}
          {input("postalCode", t("form.postalCode"))}
          {input("accommodationPhone", t("hol.accommodationPhone"), { type: "tel" })}
        </div>
      ) : null}

      {step === 3 ? (
        <>
          <fieldset className="form-fieldset" aria-describedby={errors.equipment ? "hr-eq-err" : undefined}>
            <legend>{t("hol.equipment")}</legend>
            <div className="equipment-list">
              {EQUIPMENT.map((e) => (
                <div key={e} className={`equipment-row${equipment[e] ? " is-selected" : ""}`}>
                  <label className="form-check" htmlFor={`hr-eq-${e}`}><input id={`hr-eq-${e}`} type="checkbox" checked={Boolean(equipment[e])} onChange={(x) => setEquipment({ ...equipment, [e]: x.target.checked ? 1 : 0 })} /><span>{t(`hol.eq.${e}`)}</span></label>
                  {equipment[e] ? <label className="qty">{t("hol.quantity")} <input type="number" min={1} max={20} value={equipment[e]} onChange={(x) => setEquipment({ ...equipment, [e]: Math.max(1, Math.min(20, Number(x.target.value) || 1)) })} /></label> : null}
                </div>
              ))}
            </div>
            {errors.equipment ? <p className="form-error" id="hr-eq-err"><Icon name="alert" />{errors.equipment}</p> : null}
          </fieldset>
          <div className="form-grid">
            {input("flowRate", t("hol.flowRate"))}
            {input("existingDevice", t("hol.existingDevice"))}
          </div>
          {check("hcp", t("hol.hcp"), errors.hcp)}
          {check("health", t("hol.healthConsent"), errors.health)}
        </>
      ) : null}

      {step === 4 ? (
        <div className="form-grid">
          {input("firstName", t("form.firstName"), { required: true, autoComplete: "given-name" })}
          {input("lastName", t("form.lastName"), { required: true, autoComplete: "family-name" })}
          {input("email", t("form.email"), { type: "email", required: true, autoComplete: "email" })}
          {input("phone", t("form.phone"), { type: "tel", required: true, autoComplete: "tel" })}
          <div className="form-field form-field-wide">
            <label htmlFor="hr-notes">{t("hol.notes")} <span className="form-req">({t("form.optional")})</span></label>
            <textarea id="hr-notes" rows={3} maxLength={2000} value={v.notes ?? ""} onChange={(e) => set("notes", e.target.value)} />
          </div>
          {check("privacy", `${t("form.privacy")}`, errors.privacy)}
          {privacyHref ? <p className="form-hint form-field-wide"><a href={privacyHref}>{t("form.privacyLink")}</a></p> : null}
        </div>
      ) : null}

      {step === 5 ? (
        <dl className="review-list">
          {[
            [1, t("hol.step1"), `${countryName(v.destinationCountry!)}${v.destinationRegion ? ` (${v.destinationRegion})` : ""}, ${v.destinationCity} · ${v.travelFrom} → ${v.travelTo}${isFlying ? ` · ✈︎` : ""}`],
            [2, t("hol.step2"), `${t(`hol.acc.${v.accommodationType}`)}${v.accommodationName ? `: ${v.accommodationName}` : ""} · ${v.street}${v.postalCode ? `, ${v.postalCode}` : ""}`],
            [3, t("hol.step3"), Object.entries(equipment).filter(([, n]) => n > 0).map(([e, n]) => `${n}× ${t(`hol.eq.${e}`)}`).join(", ") + (v.flowRate ? ` · ${v.flowRate}` : "")],
            [4, t("hol.step4"), `${v.firstName} ${v.lastName} · ${v.email} · ${v.phone}`],
          ].map(([n, label, value]) => (
            <div key={String(n)}><dt>{label}</dt><dd>{value} <button type="button" className="link-button" onClick={() => setStep(Number(n))}>{t("hol.edit")}</button></dd></div>
          ))}
        </dl>
      ) : null}

      <div className="hp" aria-hidden="true"><label htmlFor="hr-website">Website</label><input id="hr-website" name="website" type="text" tabIndex={-1} autoComplete="off" /></div>
      <div className="step-actions">
        {step > 1 ? <button type="button" className="btn btn-secondary" onClick={() => { setErrors({}); setStep(step - 1); }}>{t("hol.back")}</button> : <span />}
        <button type="submit" className="btn btn-primary btn-submit" disabled={state === "sending"}>
          {step < 5 ? <>{t("hol.next")}<Icon name="arrowRight" /></> : state === "sending" ? t("form.sending") : <>{t("hol.submit")}<Icon name="arrowRight" /></>}
        </button>
      </div>
    </form>
  );
}
