"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, fmtDate, SelectField, SkeletonRows, StatusBadge, Tabs, TextField, useToast } from "@/components/admin/ui";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import { MediaBrowser } from "@/components/admin/MediaPicker";
import { BLOG_CATEGORY_LABEL } from "@/components/admin/blog-labels";
import { Icon } from "@/components/Icon";

interface Tr { title: string; slug: string; excerpt: string | null; body: string; sources: { title: string; url: string }[] | null; seo: { title?: string; description?: string; robots?: string } | null; status: string; publishAt: string | null; live: boolean; path: string; reviewValid: boolean; reviewedAt: string | null; reviewedByName: string | null; updatedAt: string; updatedByName: string | null; aiGeneratedAt: string | null }
interface Post { aiAvailable: boolean; id: string; categoryKey: string; requiresMedicalReview: boolean; isFeatured: boolean; featuredImageId: string | null; tags: string[]; author: string | null; locales: string[]; image: { url: string } | null; translations: Record<string, Tr> }
const NEXT: Record<string, string[]> = { DRAFT: ["IN_REVIEW", "PUBLISHED", "SCHEDULED", "ARCHIVED"], IN_REVIEW: ["DRAFT", "PUBLISHED", "SCHEDULED"], SCHEDULED: ["DRAFT", "PUBLISHED"], PUBLISHED: ["DRAFT", "ARCHIVED"], ARCHIVED: ["DRAFT"] };
const ACTION: Record<string, string> = { IN_REVIEW: "Send for review", PUBLISHED: "Publish now", SCHEDULED: "Schedule", DRAFT: "Back to draft", ARCHIVED: "Archive" };
const PERM: Record<string, string> = { PUBLISHED: "blog.publish", SCHEDULED: "blog.publish", ARCHIVED: "blog.archive" };

export default function BlogEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const [p, setP] = useState<Post | null>(null);
  const [lang, setLang] = useState("nl");
  const [f, setF] = useState<{ title: string; slug: string; excerpt: string; body: string; sources: { title: string; url: string }[]; seoTitle: string; seoDescription: string; noindex: boolean } | null>(null);
  const [meta, setMeta] = useState<{ categoryKey: string; requiresMedicalReview: boolean; isFeatured: boolean; featuredImageId: string | null; tags: string } | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [picking, setPicking] = useState(false);
  const [schedule, setSchedule] = useState<string | null>(null);

  const load = useCallback(async (l = lang) => {
    const r = await api<Post>(`/admin/blog/${id}`);
    setP(r);
    setMeta({ categoryKey: r.categoryKey, requiresMedicalReview: r.requiresMedicalReview, isFeatured: r.isFeatured, featuredImageId: r.featuredImageId, tags: r.tags.join(", ") });
    const t = r.translations[l];
    setF({ title: t?.title ?? "", slug: t?.slug ?? "", excerpt: t?.excerpt ?? "", body: t?.body ?? "", sources: t?.sources ?? [], seoTitle: t?.seo?.title ?? "", seoDescription: t?.seo?.description ?? "", noindex: Boolean(t?.seo?.robots?.startsWith("noindex")) });
    setDirty(false);
  }, [id, lang]);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, [load]);
  if (!p || !f || !meta) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={10} />;
  const t = p.translations[lang];
  const set = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setDirty(true); };
  const save = async () => {
    setError("");
    try {
      const r = await api<{ reviewReset: boolean }>(`/admin/blog/${id}/translations/${lang}`, { method: "PUT", body: { title: f.title, slug: f.slug, excerpt: f.excerpt, body: f.body, sources: f.sources.filter((s) => s.title.trim()), seo: { title: f.seoTitle, description: f.seoDescription, robots: f.noindex ? "noindex,follow" : "index,follow" } } });
      toast(r.reviewReset ? "Saved. The medical review must be repeated." : "Saved");
      await load();
      return true;
    } catch (e) { setError(e instanceof ApiError && e.code === "REVIEW_REQUIRED" ? e.message : errorText(e)); return false; }
  };
  const move = async (to: string, publishAt?: string) => {
    if (dirty && !(await save())) return;
    try { await api(`/admin/blog/${id}/translations/${lang}/transition`, { body: { to, publishAt } }); toast("Status updated"); await load(); }
    catch (e) { setError(errorText(e)); }
  };
  const editable = !t?.live || can("blog.publish");

  return (
    <>
      <div className="page-header">
        <div><p className="small"><a href="/admin/blog">← Knowledge centre</a></p><h1>{f.title || "Untitled"}</h1><p>{BLOG_CATEGORY_LABEL[p.categoryKey]}{p.author ? ` · by ${p.author}` : ""}{t ? ` · last saved ${fmtDate(t.updatedAt)}${t.updatedByName ? ` by ${t.updatedByName}` : ""}` : ""}</p></div>
        <div className="btn-row">{t?.live ? <a className="btn btn-secondary" href={t.path} target="_blank" rel="noopener"><Icon name="globe" />View live</a> : null}{editable ? <button className="btn btn-primary" disabled={!dirty} onClick={() => void save()}>{dirty ? "Save" : "Saved"}</button> : null}</div>
      </div>
      <Tabs label="Language" active={lang} onChange={(l) => { if (dirty && !confirm("Discard unsaved changes?")) return; setLang(l); void load(l); }} tabs={p.locales.map((l) => ({ id: l, label: <>{l.toUpperCase()} {p.translations[l] ? <StatusBadge status={p.translations[l]!.status} /> : <span className="badge badge-missing">new</span>}</> }))} />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {t?.aiGeneratedAt ? <Alert tone="warning"><strong>Machine translation</strong> drafted by AI on {fmtDate(t.aiGeneratedAt)}. Check every sentence and the sources before publishing; medical articles also need a reviewer.</Alert> : null}
      {t?.live && !can("blog.publish") ? <Alert tone="info">This language version is live. Only publishers can change it.</Alert> : null}
      {p.requiresMedicalReview && t ? <Alert tone={t.reviewValid ? "success" : "warning"}>{t.reviewValid ? `Medically reviewed by ${t.reviewedByName} on ${fmtDate(t.reviewedAt)}.` : "Not yet reviewed after the last change. A Medical Content Reviewer must approve before publication."}</Alert> : null}

      <div className="split">
        <fieldset disabled={!editable} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <section className="card">
            <TextField label="Title" value={f.title} onChange={(title) => set({ title })} max={160} required />
            <TextField label="Web address" value={f.slug} onChange={(slug) => set({ slug })} hint={`Empty: generated from the title. ${t ? t.path : ""}`} />
            <TextField label="Introduction (shown in lists and search results)" value={f.excerpt} onChange={(excerpt) => set({ excerpt })} multiline rows={2} max={400} />
            <RichTextEditor label="Article" value={f.body} onChange={(body) => set({ body })} />
          </section>
          <section className="card">
            <h2>Sources</h2>
            <p className="small muted">Required for medical and regulatory articles: guidelines, manufacturer documents, legislation.</p>
            {f.sources.map((s, i) => (
              <div key={i} className="grid" style={{ gridTemplateColumns: "2fr 2fr auto", gap: 8, marginBottom: 6 }}>
                <input type="text" aria-label="Source title" placeholder="Title" value={s.title} onChange={(e) => set({ sources: f.sources.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
                <input type="url" aria-label="Source URL" placeholder="https://…" value={s.url} onChange={(e) => set({ sources: f.sources.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)) })} />
                <button type="button" className="btn btn-ghost btn-icon" aria-label="Remove source" onClick={() => set({ sources: f.sources.filter((_, j) => j !== i) })}><Icon name="close" /></button>
              </div>
            ))}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ sources: [...f.sources, { title: "", url: "" }] })}><Icon name="plus" />Add source</button>
          </section>
          <section className="card">
            <h2>Search engines</h2>
            <TextField label="SEO title" value={f.seoTitle} onChange={(seoTitle) => set({ seoTitle })} max={70} />
            <TextField label="Meta description" value={f.seoDescription} onChange={(seoDescription) => set({ seoDescription })} max={170} multiline rows={2} />
            <Checkbox label="Hide from search engines (noindex)" checked={f.noindex} onChange={(noindex) => set({ noindex })} />
          </section>
        </fieldset>
        <aside>
          {t ? (
            <section className="card">
              <h2>Publication ({lang.toUpperCase()})</h2>
              <p><StatusBadge status={t.status} />{t.publishAt && t.status === "SCHEDULED" ? <span className="small"> {fmtDate(t.publishAt)}</span> : null}</p>
              {p.requiresMedicalReview && can("blog.approve") && !t.reviewValid ? <button className="btn btn-success" style={{ width: "100%", marginBottom: 8 }} onClick={async () => { if (dirty && !(await save())) return; try { await api(`/admin/blog/${id}/translations/${lang}/approve`, { method: "POST" }); toast("Approved"); await load(); } catch (e) { setError(errorText(e)); } }}><Icon name="shield" />Approve medical content</button> : null}
              <div style={{ display: "grid", gap: 8 }}>
                {(NEXT[t.status] ?? []).filter((s) => can(PERM[s] ?? "blog.edit")).map((s) => (
                  <button key={s} className={`btn ${s === "PUBLISHED" ? "btn-primary" : "btn-secondary"}`} onClick={() => (s === "SCHEDULED" ? setSchedule("") : void move(s))}>{ACTION[s]}</button>
                ))}
              </div>
            </section>
          ) : <Alert tone="info">Write the {lang.toUpperCase()} version and save to create it.</Alert>}
          <section className="card">
            <h2>Article</h2>
            <fieldset disabled={!can("blog.edit")} style={{ border: 0, padding: 0, margin: 0 }}>
              <SelectField label="Category" value={meta.categoryKey} onChange={(categoryKey) => setMeta({ ...meta, categoryKey })} options={Object.entries(BLOG_CATEGORY_LABEL).map(([value, label]) => ({ value, label }))} />
              <Checkbox label="Needs medical review" checked={meta.requiresMedicalReview} onChange={(requiresMedicalReview) => setMeta({ ...meta, requiresMedicalReview })} hint="Switching off requires approval rights." />
              <Checkbox label="Featured (shown large on the overview)" checked={meta.isFeatured} onChange={(isFeatured) => setMeta({ ...meta, isFeatured })} />
              <TextField label="Tags (comma-separated)" value={meta.tags} onChange={(tags) => setMeta({ ...meta, tags })} />
              <div className="field">
                <span className="label">Featured image</span>
                {p.image && meta.featuredImageId === p.featuredImageId ? <img src={p.image.url} alt="" style={{ width: "100%", borderRadius: 8 }} /> : meta.featuredImageId ? <p className="small muted">New image selected (save to apply)</p> : <p className="small muted">None</p>}
                <div className="btn-row"><button type="button" className="btn btn-secondary btn-sm" onClick={() => setPicking(true)}>Choose</button>{meta.featuredImageId ? <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMeta({ ...meta, featuredImageId: null })}>Remove</button> : null}</div>
              </div>
              <button className="btn btn-secondary btn-sm" onClick={async () => {
                try { await api(`/admin/blog/${id}`, { method: "PUT", body: { ...meta, tags: meta.tags.split(",").map((x) => x.trim()).filter(Boolean) } }); toast("Saved"); await load(); } catch (e) { setError(errorText(e)); }
              }}>Save article settings</button>
            </fieldset>
          </section>
          {p.aiAvailable && can("blog.edit") && !t?.live ? (
            <button className="btn btn-ghost btn-sm" style={{ marginBottom: 12 }} onClick={async () => {
              const from = p.locales.find((l) => l !== lang && p.translations[l]);
              if (!from) return setError("Write another language version first.");
              if (t && !confirm(`Replace the ${lang.toUpperCase()} text with an AI translation of the ${from.toUpperCase()} version?`)) return;
              try { await api(`/admin/blog/${id}/translations/${lang}/ai-translate`, { body: { from, overwrite: Boolean(t) } }); toast("AI draft ready. Check it before publishing."); await load(); } catch (e) { setError(errorText(e)); }
            }}>Draft {lang.toUpperCase()} with AI</button>
          ) : null}
          {can("blog.delete") ? <button className="btn btn-danger btn-sm" onClick={async () => { if (confirm("Delete this article in all languages?")) { await api(`/admin/blog/${id}`, { method: "DELETE" }); location.href = "/admin/blog"; } }}>Delete article</button> : null}
        </aside>
      </div>
      <Dialog open={picking} onClose={() => setPicking(false)} title="Choose image" wide>
        <MediaBrowser type="image" onSelect={(m) => { setMeta({ ...meta, featuredImageId: m.id }); setPicking(false); }} />
      </Dialog>
      <Dialog open={schedule !== null} onClose={() => setSchedule(null)} title="Schedule publication"
        footer={<><button className="btn btn-secondary" onClick={() => setSchedule(null)}>Cancel</button><button className="btn btn-primary" disabled={!schedule} onClick={async () => { await move("SCHEDULED", new Date(schedule!).toISOString()); setSchedule(null); }}>Schedule</button></>}>
        <div className="field"><label htmlFor="sp">Publish on</label><input id="sp" type="datetime-local" value={schedule ?? ""} onChange={(e) => setSchedule(e.target.value)} /></div>
      </Dialog>
    </>
  );
}
