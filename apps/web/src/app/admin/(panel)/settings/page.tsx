"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, SkeletonRows, Tabs, TextField, useToast } from "@/components/admin/ui";

type Values = Record<string, any>;

const FEATURES: { key: string; label: string; hint: string; available: boolean }[] = [
  { key: "comingSoon", label: "Coming Soon mode", hint: "Visitors see a holding page with emergency contact details. Signed-in admins still see the full site.", available: true },
  { key: "holidayDelivery", label: "Holiday delivery requests", hint: "Five-step online request on the holiday delivery page.", available: true },
  { key: "onlinePayments", label: "Online payments", hint: "Optional module; requires business and legal approval.", available: false },
  { key: "aiAssistance", label: "AI translation drafts", hint: "Adds “Draft with AI” to the page editor (needs ANTHROPIC_API_KEY on the server). Results are drafts that a person checks and publishes; text is sent to Anthropic for processing.", available: true },
  { key: "newsletter", label: "Newsletter", hint: "Optional.", available: false },
];

export default function SettingsPage() {
  const can = useCan();
  const toast = useToast();
  const [values, setValues] = useState<Values | null>(null);
  const [texts, setTexts] = useState<Record<string, Record<string, string>>>({});
  const [tab, setTab] = useState("contact");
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

  const contact = values["business.contact"];
  const features = values["features"];

  const SaveBtn = ({ k }: { k: string }) => (editable ? <button className="btn btn-primary" onClick={() => save(k)}>Save</button> : null);
  const field = (group: string, obj: Values, key: string, label: string, extra: Partial<Parameters<typeof TextField>[0]> = {}) => (
    <TextField key={`${group}.${key}`} label={label} value={obj[key] ?? ""} onChange={(v) => setGroup(group, { [key]: v })} {...extra} />
  );

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Settings</h1>
        </div>
      </div>
      <Tabs label="Settings groups" active={tab} onChange={setTab} tabs={[
        { id: "contact", label: "Contact" }, { id: "texts", label: "Texts (per language)" },
        { id: "features", label: "Features" },
      ]} />
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0 }}>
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
      </fieldset>
    </>
  );
}
