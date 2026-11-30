"use client";
// GDPR rights request (spec §32). The requester confirms by e-mail before anything is handled.
import { useRef, useState } from "react";
import { Icon } from "../Icon";

const TYPES = ["ACCESS", "RECTIFICATION", "ERASURE", "RESTRICTION", "PORTABILITY", "OBJECTION"];

export function PrivacyRequestForm({ labels, locale, title, intro }: { labels: Record<string, string>; locale: string; title?: string; intro?: string }) {
  const t = (k: string) => labels[k] ?? k;
  const [f, setF] = useState({ type: "ACCESS", email: "", name: "", details: "" });
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState("");
  const startedAt = useRef(Date.now());
  if (state === "done") return <div className="form-card form-success" role="status"><span className="icon-circle"><Icon name="check" /></span><p>{t("priv.sent")}</p></div>;
  return (
    <form className="form-card" noValidate aria-labelledby={title ? "pr-title" : undefined} onSubmit={async (e) => {
      e.preventDefault();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) { setError(t("form.errorEmail")); return; }
      setState("sending"); setError("");
      const website = (e.currentTarget.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
      const r = await fetch("/api/public/privacy-requests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...f, locale, website, startedAt: startedAt.current }) }).catch(() => null);
      if (r?.ok) { setState("done"); window.dispatchEvent(new CustomEvent("ft:track", { detail: { type: "form_submit", label: "privacy" } })); } else { setState("error"); setError(t("form.errorGeneric")); }
    }}>
      {title ? <h2 id="pr-title">{title}</h2> : null}
      {intro ? <p className="form-intro">{intro}</p> : null}
      {error ? <div className="form-summary" role="alert"><strong>{error}</strong></div> : null}
      <fieldset className="form-fieldset">
        <legend>{t("priv.type")}</legend>
        <div className="equipment-list">
          {TYPES.map((x) => <label key={x} className={`equipment-row${f.type === x ? " is-selected" : ""}`}><span className="form-check"><input type="radio" name="ptype" checked={f.type === x} onChange={() => setF({ ...f, type: x })} /><span>{t(`priv.type.${x}`)}</span></span></label>)}
        </div>
      </fieldset>
      <div className="form-grid">
        <div className="form-field"><label htmlFor="pr-email">{t("priv.email")} <span className="form-req">({t("form.required")})</span></label><input id="pr-email" type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div className="form-field"><label htmlFor="pr-name">{t("priv.name")} <span className="form-req">({t("form.optional")})</span></label><input id="pr-name" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        <div className="form-field form-field-wide"><label htmlFor="pr-details">{t("priv.details")} <span className="form-req">({t("form.optional")})</span></label><textarea id="pr-details" rows={4} maxLength={3000} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} /></div>
      </div>
      <div className="hp" aria-hidden="true"><label htmlFor="pr-website">Website</label><input id="pr-website" name="website" tabIndex={-1} autoComplete="off" /></div>
      <button type="submit" className="btn btn-primary btn-submit" disabled={state === "sending"}>{state === "sending" ? t("form.sending") : t("priv.submit")}</button>
      <p className="form-hint" style={{ marginTop: 12 }}><a href="/portal/profile">{t("priv.portalHint")}</a></p>
    </form>
  );
}
