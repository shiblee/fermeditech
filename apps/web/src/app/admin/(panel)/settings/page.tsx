"use client";
import { useEffect, useState } from "react";
import { checkBrandContrast, contrastRatio, isHexColor, techTextColor } from "@fermeditech/shared";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, SkeletonRows, Tabs, TextField, useToast } from "@/components/admin/ui";

type Values = Record<string, any>;

const FEATURES: { key: string; label: string; hint: string; available: boolean }[] = [
  { key: "comingSoon", label: "Coming Soon mode", hint: "Visitors see a holding page with emergency contact details. Signed-in staff still see the full site.", available: true },
  { key: "customerRegistration", label: "Customer registration", hint: "Anyone can create a customer portal account (with e-mail verification). Off: only invited customers get access.", available: true },
  { key: "deviceRegistration", label: "Device registration", hint: "Portal customers can register their own devices for verification.", available: true },
  { key: "rentalInquiries", label: "Online rental requests", hint: "Rental form with live availability on product pages that allow rental, and in the customer portal.", available: true },
  { key: "holidayDelivery", label: "Holiday delivery requests", hint: "Five-step online request on the holiday delivery page, and in the customer portal.", available: true },
  { key: "trainingBookings", label: "Training bookings", hint: "Online booking for open dates and on-site requests on the training page.", available: true },
  { key: "blog", label: "Knowledge centre (blog)", hint: "Public article pages under /nl/kennisbank and /en/knowledge, in the sitemap and footer once articles are live.", available: true },
  { key: "onlinePayments", label: "Online payments", hint: "Optional module; requires business and legal approval.", available: false },
  { key: "aiAssistance", label: "AI translation drafts", hint: "Adds “Draft with AI” to the page and article editors (needs ANTHROPIC_API_KEY on the server). Results are drafts that a person checks and publishes; text is sent to Anthropic for processing.", available: true },
  { key: "newsletter", label: "Newsletter", hint: "Optional.", available: false },
  { key: "analytics", label: "Website analytics", hint: "First-party and anonymous; only after the visitor accepts in the cookie banner. Shows the banner and the footer “Cookie settings” link.", available: true },
];

export default function SettingsPage() {
  const can = useCan();
  const toast = useToast();
  const [values, setValues] = useState<Values | null>(null);
  const [texts, setTexts] = useState<Record<string, Record<string, string>>>({});
  const [tab, setTab] = useState("company");
  const [error, setError] = useState("");
  const editable = can("settings.edit");

  useEffect(() => {
    api<{ values: Values; texts: Record<string, Record<string, string>> }>("/admin/settings")
      .then((r) => { setValues(r.values); setTexts(r.texts); })
      .catch((e) => setError(errorText(e)));
  }, []);

  if (!values) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows />;

  const setGroup = (key: string, patch: Record<string, unknown>) => setValues({ ...values, [key]: { ...values[key], ...patch } });
  const save = async (key: string) => {
    setError("");
    try {
      await api(`/admin/settings/${key}`, { method: "PUT", body: values[key] });
      toast("Settings saved");
    } catch (e) {
      setError(errorText(e));
    }
  };
  const saveTexts = async (locale: string) => {
    setError("");
    try {
      await api(`/admin/settings/texts/${locale}`, { method: "PUT", body: texts[locale] });
      toast(`${locale.toUpperCase()} texts saved`);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const company = values["general.company"];
  const address = values["general.address"];
  const contact = values["business.contact"];
  const colors = values["branding.colors"];
  const features = values["features"];
  const social = values["social"];
  const colorsValid = [colors.primary, colors.navy, colors.tech, colors.accent].every(isHexColor);
  const issues = colorsValid ? checkBrandContrast(colors) : [];

  const SaveBtn = ({ k }: { k: string }) => (editable ? <button className="btn btn-primary" onClick={() => save(k)}>Save</button> : null);
  const field = (group: string, obj: Values, key: string, label: string, extra: Partial<Parameters<typeof TextField>[0]> = {}) => (
    <TextField label={label} value={obj[key] ?? ""} onChange={(v) => setGroup(group, { [key]: v })} {...extra} />
  );

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Settings</h1>
          <p>Company details, contact numbers, branding and feature switches used across the website.</p>
        </div>
      </div>
      <Tabs label="Settings groups" active={tab} onChange={setTab} tabs={[
        { id: "company", label: "Company" }, { id: "contact", label: "Contact" }, { id: "texts", label: "Texts (per language)" },
        { id: "branding", label: "Branding" }, { id: "features", label: "Features" }, { id: "quotations", label: "Quotations" }, { id: "social", label: "Social media" },
      ]} />
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
        {tab === "company" ? (
          <>
            <section className="card">
              <div className="card-head"><h2>Company</h2><SaveBtn k="general.company" /></div>
              <div className="grid grid-2">
                {field("general.company", company, "name", "Display name")}
                {field("general.company", company, "legalName", "Legal name")}
                {field("general.company", company, "kvkNumber", "KvK number", { hint: "Shown in the footer when filled in." })}
                {field("general.company", company, "vatNumber", "VAT (BTW) number")}
                {field("general.company", company, "websiteUrl", "Website URL", { hint: "https://…" })}
                {field("general.company", company, "timezone", "Time zone")}
                {field("general.company", company, "logoUrl", "Logo URL", { hint: "Upload in the media library and paste the address (SVG or PNG)." })}
                {field("general.company", company, "faviconUrl", "Favicon URL")}
              </div>
            </section>
            <section className="card">
              <div className="card-head"><h2>Map location</h2><SaveBtn k="general.location" /></div>
              <p className="muted small">Used by the map sections. Find the coordinates on openstreetmap.org (right-click → "Show address").</p>
              <div className="grid grid-3">
                <TextField label="Latitude" value={String(values["general.location"]?.lat ?? "")} onChange={(v) => setGroup("general.location", { lat: Number(v) })} />
                <TextField label="Longitude" value={String(values["general.location"]?.lng ?? "")} onChange={(v) => setGroup("general.location", { lng: Number(v) })} />
                <TextField label="Zoom (3–19)" value={String(values["general.location"]?.zoom ?? 16)} onChange={(v) => setGroup("general.location", { zoom: Number(v) })} />
              </div>
            </section>
            <section className="card">
              <div className="card-head"><h2>Address</h2><SaveBtn k="general.address" /></div>
              <div className="grid grid-2">
                {field("general.address", address, "street", "Street and number")}
                {field("general.address", address, "postalCode", "Postal code")}
                {field("general.address", address, "city", "City")}
                {field("general.address", address, "country", "Country code", { hint: "Two letters, e.g. NL" })}
              </div>
            </section>
          </>
        ) : null}

        {tab === "contact" ? (
          <section className="card">
            <div className="card-head"><h2>Contact numbers &amp; e-mail</h2><SaveBtn k="business.contact" /></div>
            <Alert tone="info">The 24/7 number is shown in the header, on mobile in a sticky call bar, and on the breakdown and contact pages.</Alert>
            <div className="grid grid-2">
              {field("business.contact", contact, "emergencyPhone", "24/7 breakdown number", { type: "tel" })}
              {field("business.contact", contact, "customerServicePhone", "Customer service phone", { type: "tel" })}
              {field("business.contact", contact, "customerServiceEmail", "Customer service e-mail", { type: "email" })}
              {field("business.contact", contact, "holidayPhone", "Holiday delivery phone", { type: "tel" })}
              {field("business.contact", contact, "holidayEmail", "Holiday delivery e-mail", { type: "email" })}
              {field("business.contact", contact, "privacyEmail", "Privacy requests e-mail", { type: "email" })}
            </div>
          </section>
        ) : null}

        {tab === "texts" ? (
          <div className="grid grid-2">
            {Object.keys(texts).sort().map((l) => (
              <section key={l} className="card">
                <div className="card-head"><h2>{l === "nl" ? "Nederlands" : l === "en" ? "English" : l}</h2>{editable ? <button className="btn btn-primary" onClick={() => saveTexts(l)}>Save</button> : null}</div>
                {([
                  ["tagline", "Tagline (under the logo)", 160, false],
                  ["description", "Company description (footer, search engines)", 600, true],
                  ["openingHours", "Opening hours", 200, false],
                  ["emergencyMedicalNotice", "Medical emergency notice", 400, true],
                  ["comingSoonTitle", "Coming Soon: title", 120, false],
                  ["comingSoonText", "Coming Soon: text", 400, true],
                  ["footerNote", "Footer note (optional)", 300, false],
                ] as const).map(([k, label, max, multi]) => (
                  <TextField key={k} label={label} value={texts[l]?.[k] ?? ""} max={max} multiline={multi} rows={2} onChange={(v) => setTexts({ ...texts, [l]: { ...texts[l], [k]: v } })} />
                ))}
              </section>
            ))}
          </div>
        ) : null}

        {tab === "branding" ? (
          <section className="card">
            <div className="card-head"><h2>Brand colours</h2>{editable ? <button className="btn btn-primary" disabled={!colorsValid || issues.length > 0} onClick={() => save("branding.colors")}>Save</button> : null}</div>
            <p className="muted">Colours are checked against WCAG 2.2 AA. Combinations that would make text hard to read cannot be saved.</p>
            <div className="grid grid-4">
              {([["primary", "Primary blue (buttons, links)"], ["navy", "Deep navy (top bar, footer)"], ["tech", "Logo blue (accents, logo)"], ["accent", "Logo red (highlights, 24/7 button)"]] as const).map(([k, label]) => (
                <div key={k} className="field">
                  <label htmlFor={`c-${k}`}>{label}</label>
                  <div className="color-input">
                    <input type="color" aria-label={`${label} picker`} value={isHexColor(colors[k]) ? colors[k] : "#000000"} onChange={(e) => setGroup("branding.colors", { [k]: e.target.value.toUpperCase() })} />
                    <input id={`c-${k}`} type="text" value={colors[k]} onChange={(e) => setGroup("branding.colors", { [k]: e.target.value })} />
                  </div>
                  {isHexColor(colors[k]) ? <span className="hint">On white: {contrastRatio(colors[k], "#FFFFFF")}:1</span> : <span className="error">Use a 6-digit hex value</span>}
                </div>
              ))}
            </div>
            {issues.length ? (
              <Alert tone="danger">
                <strong>Not accessible:</strong>
                <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                  {issues.map((i) => (
                    <li key={i.pairing}>{i.pairing}: {i.ratio}:1 (needs {i.required}:1). Suggested: <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGroup("branding.colors", { [i.pairing.includes("navy") ? "navy" : i.pairing.includes("Tech") ? "tech" : /accent/i.test(i.pairing) ? "accent" : "primary"]: i.suggestion })}>{i.suggestion}</button></li>
                  ))}
                </ul>
              </Alert>
            ) : colorsValid ? <Alert tone="success">All colour combinations meet WCAG 2.2 AA. Text in the technology blue uses {techTextColor(colors.tech)} automatically.</Alert> : null}
            {colorsValid ? (
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8 }} aria-label="Preview">
                <span style={{ background: colors.primary, color: "#fff", padding: "10px 18px", borderRadius: 999, fontWeight: 600 }}>Primary button</span>
                <span style={{ background: colors.navy, color: "#fff", padding: "10px 18px", borderRadius: 8 }}>Footer text</span>
                <span style={{ color: colors.primary, padding: "10px 0", fontWeight: 600, textDecoration: "underline" }}>Link text</span>
                <span style={{ borderBottom: `3px solid ${colors.tech}`, padding: "10px 0", color: techTextColor(colors.tech), fontWeight: 600 }}>Accent</span>
                <span style={{ background: colors.accent, color: "#fff", padding: "10px 18px", borderRadius: 999, fontWeight: 600 }}>24/7 button</span>
                <span style={{ font: "800 1.5rem/1 var(--font-heading)", padding: "6px 0" }}><span style={{ color: colors.tech }}>Fer</span><span style={{ color: colors.accent }}>medi</span><span style={{ color: colors.tech }}>tech</span></span>
              </div>
            ) : null}
          </section>
        ) : null}

        {tab === "features" ? (
          <section className="card">
            <div className="card-head"><h2>Features</h2>{can("settings.manage") ? <button className="btn btn-primary" onClick={() => save("features")}>Save</button> : null}</div>
            <p className="muted">Switching a module off hides its public entry points and stops new submissions. Existing records are never deleted.</p>
            <fieldset disabled={!can("settings.manage")} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 10 }}>
              {FEATURES.map((f) => (
                <div key={f.key} style={{ opacity: f.available ? 1 : 0.6 }}>
                  <Checkbox label={`${f.label}${f.available ? "" : " (not yet available)"}`} checked={Boolean(features[f.key])} disabled={!f.available} onChange={(v) => setGroup("features", { [f.key]: v })} hint={f.hint} />
                </div>
              ))}
            </fieldset>
          </section>
        ) : null}

        {tab === "quotations" ? (() => {
          const qv = values["business.quotations"] ?? { validityDays: 30, vatRates: [{ label: "21 %", bp: 2100 }], defaultVatBp: 2100, termsNl: "", termsEn: "" };
          const rates = qv.vatRates as { label: string; bp: number }[];
          const setQ = (patch: Record<string, unknown>) => setValues({ ...values, "business.quotations": { ...qv, ...patch } });
          return (
            <section className="card">
              <div className="card-head"><h2>Quotations</h2><SaveBtn k="business.quotations" /></div>
              <Alert tone="info">Confirm the VAT treatment of medical aids with the accountant (decision D4) and the standard validity period (open question Q8).</Alert>
              <div className="grid grid-2">
                <TextField label="Valid for (days)" type="number" value={String(qv.validityDays)} onChange={(v) => setQ({ validityDays: Math.max(1, Number(v) || 1) })} />
                <div className="field"><label htmlFor="dvat">Default VAT rate</label><select id="dvat" value={qv.defaultVatBp} onChange={(e) => setQ({ defaultVatBp: Number(e.target.value) })}>{rates.map((r) => <option key={r.bp} value={r.bp}>{r.label}</option>)}</select></div>
              </div>
              <h3>VAT rates offered on quotation lines</h3>
              {rates.map((r, i) => (
                <div key={i} className="grid" style={{ gridTemplateColumns: "1fr 160px auto", gap: 8, marginBottom: 6 }}>
                  <input type="text" aria-label="Label" value={r.label} onChange={(e) => setQ({ vatRates: rates.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
                  <input type="number" aria-label="Percentage" step="0.01" min={0} max={100} value={r.bp / 100} onChange={(e) => setQ({ vatRates: rates.map((x, j) => (j === i ? { ...x, bp: Math.round(Number(e.target.value) * 100) } : x)) })} />
                  <button type="button" className="btn btn-ghost btn-sm" disabled={rates.length <= 1} onClick={() => setQ({ vatRates: rates.filter((_, j) => j !== i) })}>Remove</button>
                </div>
              ))}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQ({ vatRates: [...rates, { label: "New rate", bp: 0 }] })}>Add rate</button>
              <div className="grid grid-2" style={{ marginTop: 16 }}>
                <TextField label="Terms on the quotation (Dutch)" value={qv.termsNl} onChange={(termsNl) => setQ({ termsNl })} multiline rows={4} max={2000} />
                <TextField label="Terms on the quotation (English)" value={qv.termsEn} onChange={(termsEn) => setQ({ termsEn })} multiline rows={4} max={2000} />
              </div>
            </section>
          );
        })() : null}

        {tab === "social" ? (
          <section className="card">
            <div className="card-head"><h2>Social media</h2><SaveBtn k="social" /></div>
            <div className="grid grid-2">
              {["facebook", "twitter", "youtube", "linkedin", "instagram"].map((k) => field("social", social, k, k[0]!.toUpperCase() + k.slice(1), { hint: "https://… or leave empty" }))}
            </div>
          </section>
        ) : null}
      </fieldset>
    </>
  );
}
