"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, fmtDate, SkeletonRows, Tabs, TextField, useConfirm, useToast } from "@/components/admin/ui";

interface D { key: string; variables: string[]; hasAction: boolean; locales: Record<string, { default: { subject: string; body: string }; current: { subject: string; body: string } | null; updatedAt: string | null }> }

export default function TemplateEditor({ params }: { params: Promise<{ key: string }> }) {
  const { key } = use(params);
  const can = useCan();
  const toast = useToast();
  const askConfirm = useConfirm();
  const [d, setD] = useState<D | null>(null);
  const [lang, setLang] = useState("nl");
  const [f, setF] = useState({ subject: "", body: "" });
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async (l = lang) => {
    const r = await api<D>(`/admin/email-templates/${key}`);
    setD(r);
    const x = r.locales[l]!;
    setF(x.current ?? x.default);
  }, [key, lang]);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, [load]);
  useEffect(() => {
    if (!f.subject || !f.body) return;
    const h = setTimeout(() => api(`/admin/email-templates/${key}/${lang}/preview`, { body: f }).then((r) => { setPreview(r); setError(""); }).catch((e) => setError(errorText(e))), 400);
    return () => clearTimeout(h);
  }, [f, key, lang]);
  if (!d) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={8} />;
  const loc = d.locales[lang]!;
  const insert = (v: string) => {
    const el = document.getElementById("tpl-body") as HTMLTextAreaElement | null;
    const pos = el?.selectionStart ?? f.body.length;
    setF({ ...f, body: `${f.body.slice(0, pos)}{{${v}}}${f.body.slice(pos)}` });
  };
  const body = preview ? preview.html.replace(/^[\s\S]*<body[^>]*>/i, "").replace(/<\/body>[\s\S]*$/i, "") : "";
  return (
    <>
      <div className="page-header"><div><p className="small"><a href="/admin/email-templates">← E-mail templates</a></p><h1 className="mono">{key}</h1><p>{loc.current ? `Customised ${fmtDate(loc.updatedAt)}` : "Using the default text"}</p></div></div>
      <Tabs label="Language" active={lang} onChange={(l) => { setLang(l); void load(l); }} tabs={[{ id: "nl", label: "Nederlands" }, { id: "en", label: "English" }]} />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="grid grid-2" style={{ alignItems: "start", marginTop: 12 }}>
        <section className="card">
          <fieldset disabled={!can("email_templates.edit")} style={{ border: 0, padding: 0, margin: 0 }}>
            <TextField label="Subject" value={f.subject} onChange={(subject) => setF({ ...f, subject })} max={200} />
            <div className="field">
              <label htmlFor="tpl-body">Text</label>
              <textarea id="tpl-body" rows={14} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
              <span className="hint">Plain text. Leave an empty line between paragraphs.{d.hasAction ? " The button and link are added below the text." : ""}</span>
            </div>
            <div className="field"><span className="label">Insert a value</span><div className="btn-row">{d.variables.map((v) => <button key={v} type="button" className="btn btn-ghost btn-sm mono" onClick={() => insert(v)}>{`{{${v}}}`}</button>)}</div></div>
            <div className="btn-row">
              <button className="btn btn-primary" onClick={async () => { try { await api(`/admin/email-templates/${key}/${lang}`, { method: "PUT", body: f }); toast("Saved"); await load(); } catch (e) { setError(errorText(e)); } }}>Save</button>
              <button className="btn btn-secondary" onClick={async () => { try { await api(`/admin/email-templates/${key}/${lang}/preview`, { body: { sendTest: true } }); toast("Test e-mail sent to you"); } catch (e) { toast(errorText(e), true); } }}>Send me a test</button>
              {loc.current ? <button className="btn btn-ghost" onClick={async () => { if (await askConfirm({ title: "Restore the default text?", message: <p>Your changes to this e-mail are replaced by the default text.</p>, confirmLabel: "Restore default" })) { await api(`/admin/email-templates/${key}/${lang}`, { method: "DELETE" }); toast("Default restored"); await load(); } }}>Restore default</button> : null}
            </div>
          </fieldset>
        </section>
        <section className="card">
          <h2>Preview <span className="small muted">(sample values)</span></h2>
          {preview ? (
            <>
              <p><strong>{preview.subject}</strong></p>
              <div className="email-preview" dangerouslySetInnerHTML={{ __html: body }} />
            </>
          ) : <SkeletonRows rows={4} />}
        </section>
      </div>
    </>
  );
}
