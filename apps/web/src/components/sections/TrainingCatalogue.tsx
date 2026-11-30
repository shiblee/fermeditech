"use client";
// Training catalogue (spec §15): courses with open dates and seats, booking for a date or an on-site request.
import { useEffect, useRef, useState } from "react";
import { Icon } from "../Icon";

interface Session { id: string; startsAt: string; endsAt: string; location: string | null; language: string; seatsLeft: number | null }
interface Course { id: string; title: string; description: string | null; audience: string | null; objectives: string[]; format: string; durationMins: number | null; priceCents: number | null; onSiteAvailable: boolean; certificateValidityMonths: number | null; sessions: Session[] }

export function TrainingCatalogue({ labels, locale, privacyHref, enabled, title, intro }: { labels: Record<string, string>; locale: string; privacyHref?: string; enabled: boolean; title?: string; intro?: string }) {
  const t = (k: string, vars?: Record<string, string | number>) => Object.entries(vars ?? {}).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), labels[k] ?? k);
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [open, setOpen] = useState<{ course: Course; sessionId: string | null } | null>(null);
  useEffect(() => { fetch(`/api/public/training/courses?locale=${locale}`).then((r) => r.json()).then((d) => setCourses(d.items)).catch(() => setCourses([])); }, [locale]);
  const eur = (c: number) => new Intl.NumberFormat(locale === "en" ? "en-IE" : "nl-NL", { style: "currency", currency: "EUR" }).format(c / 100);
  const when = (s: Session) => {
    const d = new Date(s.startsAt);
    const opts: Intl.DateTimeFormatOptions = { timeZone: "Europe/Amsterdam" };
    return `${d.toLocaleDateString(locale === "en" ? "en-GB" : "nl-NL", { ...opts, weekday: "short", day: "numeric", month: "long", year: "numeric" })}, ${d.toLocaleTimeString(locale === "en" ? "en-GB" : "nl-NL", { ...opts, hour: "2-digit", minute: "2-digit" })}–${new Date(s.endsAt).toLocaleTimeString(locale === "en" ? "en-GB" : "nl-NL", { ...opts, hour: "2-digit", minute: "2-digit" })}`;
  };
  if (!courses || !courses.length) return null;
  return (
    <section className="section-tight" id="trainingen">
      <div className="container">
        {title ? <h2>{title}</h2> : null}
        {intro ? <p className="lead">{intro}</p> : null}
        {!enabled ? <p className="form-hint">{t("trn.disabled")}</p> : null}
        <div className="course-list">
          {courses.map((c) => (
            <article key={c.id} className="course-card" aria-labelledby={`c-${c.id}`}>
              <div className="course-main">
                <h3 id={`c-${c.id}`}>{c.title}</h3>
                <ul className="course-facts">
                  <li><Icon name="graduation" />{t(`trn.formats.${c.format}`)}</li>
                  {c.durationMins ? <li><Icon name="clock" />{t("trn.hours", { n: (c.durationMins / 60).toLocaleString(locale, { maximumFractionDigits: 1 }) })}</li> : null}
                  <li><Icon name="award" />{c.priceCents !== null ? `${eur(c.priceCents)} ${t("trn.exclVat")}` : t("trn.onRequest")}</li>
                  {c.certificateValidityMonths ? <li><Icon name="check" />{t("trn.certificate", { n: c.certificateValidityMonths })}</li> : null}
                </ul>
                {c.description ? <p>{c.description}</p> : null}
                {c.objectives.length ? <><h4>{t("trn.objectives")}</h4><ul className="check-list">{c.objectives.map((o) => <li key={o}><Icon name="check" />{o}</li>)}</ul></> : null}
                {c.audience ? <p className="form-hint"><strong>{t("trn.audience")}:</strong> {c.audience}</p> : null}
              </div>
              <div className="course-dates">
                <h4>{t("trn.dates")}</h4>
                {c.sessions.length ? (
                  <ul className="session-list">
                    {c.sessions.map((s) => (
                      <li key={s.id}>
                        <div><strong>{when(s)}</strong><div className="form-hint">{s.location}{s.language === "en" ? " · English" : ""} · {s.seatsLeft === null ? "" : s.seatsLeft > 0 ? t("trn.seatsLeft", { n: s.seatsLeft }) : t("trn.full")}</div></div>
                        {enabled ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen({ course: c, sessionId: s.id })}>{t("trn.book")}</button> : null}
                      </li>
                    ))}
                  </ul>
                ) : <p className="form-hint">{t("trn.noDates")}</p>}
                {enabled && c.onSiteAvailable ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen({ course: c, sessionId: null })}>{t("trn.onSite")}</button> : null}
              </div>
              {open?.course.id === c.id ? <BookingForm key={open.sessionId ?? "onsite"} course={c} sessionId={open.sessionId} sessions={c.sessions} t={t} locale={locale} privacyHref={privacyHref} when={when} onClose={() => setOpen(null)} /> : null}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

function BookingForm({ course, sessionId, sessions, t, locale, privacyHref, when, onClose }: {
  course: Course; sessionId: string | null; sessions: Session[]; t: (k: string, v?: Record<string, string | number>) => string; locale: string; privacyHref?: string; when: (s: Session) => string; onClose: () => void;
}) {
  const [v, setV] = useState<Record<string, string>>({ sessionId: sessionId ?? "" });
  const [people, setPeople] = useState([{ name: "", email: "", role: "" }]);
  const [privacy, setPrivacy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ reference: string; status: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const startedAt = useRef(Date.now());
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headRef.current?.focus(); }, [result]);
  const set = (k: string, x: string) => setV((o) => ({ ...o, [k]: x }));
  const onSite = !sessionId;

  if (result) {
    return (
      <div className="form-card form-success course-form" role="status">
        <h3 ref={headRef} tabIndex={-1}><Icon name="check" /> {course.title}</h3>
        <p>{t(result.status === "CONFIRMED" ? "trn.confirmed" : result.status === "WAITLISTED" ? "trn.waitlisted" : "trn.requested", { ref: result.reference })}</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>{t("form.another")}</button>
      </div>
    );
  }
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    if (!people.every((p) => p.name.trim()) || !v.firstName || !v.lastName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email ?? "") || (v.phone ?? "").replace(/\D/g, "").length < 6 || !privacy) { setError(t("form.errorSummary")); return; }
    setBusy(true);
    const honeypot = (e.currentTarget.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
    const res = await fetch("/api/public/training/bookings", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...(onSite ? { courseId: course.id, preferredDates: v.preferredDates ?? "" } : { sessionId: v.sessionId }), participants: people.filter((p) => p.name.trim()), organization: v.organization ?? "", firstName: v.firstName, lastName: v.lastName, email: v.email, phone: v.phone, notes: v.notes ?? "", locale, privacyAck: true, website: honeypot, startedAt: startedAt.current }),
    }).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) { setError((await res?.json().catch(() => null))?.error?.message ?? t("form.errorGeneric")); return; }
    setResult(await res.json());
    window.dispatchEvent(new CustomEvent("ft:track", { detail: { type: "form_submit", label: "training" } }));
  };
  const f = (name: string, label: string, type = "text", required = true, auto?: string) => (
    <div className="form-field"><label htmlFor={`tb-${course.id}-${name}`}>{label} <span className="form-req">({required ? t("form.required") : t("form.optional")})</span></label>
      <input id={`tb-${course.id}-${name}`} type={type} autoComplete={auto} value={v[name] ?? ""} onChange={(e) => set(name, e.target.value)} maxLength={200} /></div>
  );
  return (
    <form className="form-card course-form" onSubmit={submit} noValidate aria-labelledby={`tb-${course.id}-h`}>
      <div className="course-form-head">
        <h3 id={`tb-${course.id}-h`} ref={headRef} tabIndex={-1}>{t(onSite ? "trn.onSiteTitle" : "trn.bookTitle", { course: course.title })}</h3>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label={t("common.close")}><Icon name="close" /></button>
      </div>
      {error ? <div className="form-summary" role="alert"><strong>{error}</strong></div> : null}
      <div className="form-grid">
        {onSite ? (
          <div className="form-field form-field-wide"><label htmlFor={`tb-${course.id}-pd`}>{t("trn.preferredDates")} <span className="form-req">({t("form.optional")})</span></label><input id={`tb-${course.id}-pd`} value={v.preferredDates ?? ""} onChange={(e) => set("preferredDates", e.target.value)} maxLength={300} /></div>
        ) : (
          <div className="form-field form-field-wide"><label htmlFor={`tb-${course.id}-s`}>{t("trn.session")}</label>
            <select id={`tb-${course.id}-s`} value={v.sessionId} onChange={(e) => set("sessionId", e.target.value)}>{sessions.map((s) => <option key={s.id} value={s.id}>{when(s)}{s.seatsLeft === 0 ? ` (${t("trn.full")})` : ""}</option>)}</select></div>
        )}
      </div>
      <fieldset className="form-fieldset">
        <legend>{t("trn.participants")}</legend>
        {people.map((p, i) => (
          <div key={i} className="form-grid participant-row">
            <div className="form-field"><label htmlFor={`tb-${course.id}-p${i}`}>{t("trn.participantName")} {i + 1}</label><input id={`tb-${course.id}-p${i}`} value={p.name} onChange={(e) => setPeople(people.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} maxLength={120} /></div>
            <div className="form-field"><label htmlFor={`tb-${course.id}-r${i}`}>{t("trn.participantRole")} <span className="form-req">({t("form.optional")})</span></label><input id={`tb-${course.id}-r${i}`} value={p.role} onChange={(e) => setPeople(people.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)))} maxLength={120} /></div>
            {people.length > 1 ? <button type="button" className="link-button" onClick={() => setPeople(people.filter((_, j) => j !== i))}>{t("trn.remove")}</button> : null}
          </div>
        ))}
        {people.length < 30 ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPeople([...people, { name: "", email: "", role: "" }])}><Icon name="plus" />{t("trn.addParticipant")}</button> : null}
      </fieldset>
      <fieldset className="form-fieldset">
        <legend>{t("svc.contactHeading")}</legend>
        <div className="form-grid">
          {f("firstName", t("form.firstName"), "text", true, "given-name")}
          {f("lastName", t("form.lastName"), "text", true, "family-name")}
          {f("email", t("form.email"), "email", true, "email")}
          {f("phone", t("form.phone"), "tel", true, "tel")}
          {f("organization", t("form.organization"), "text", false, "organization")}
        </div>
      </fieldset>
      <div className="hp" aria-hidden="true"><label htmlFor={`tb-${course.id}-w`}>Website</label><input id={`tb-${course.id}-w`} name="website" tabIndex={-1} autoComplete="off" /></div>
      <label className="form-check" htmlFor={`tb-${course.id}-priv`} style={{ marginTop: 16 }}>
        <input id={`tb-${course.id}-priv`} type="checkbox" checked={privacy} onChange={(e) => setPrivacy(e.target.checked)} />
        <span>{t("form.privacy")} {privacyHref ? <a href={privacyHref}>{t("form.privacyLink")}</a> : null}</span>
      </label>
      <button type="submit" className="btn btn-primary btn-submit" disabled={busy}>{busy ? t("form.sending") : t("trn.submit")}</button>
    </form>
  );
}
