"use client";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { SectionEditor, type SectionDraft } from "@/components/admin/SectionEditor";
import { Alert, Dialog, fmtDate, SelectField, SkeletonRows, StatusBadge, Tabs, TextField, useToast } from "@/components/admin/ui";

interface Translation {
  id: string;
  title: string;
  slug: string;
  summary: string;
  seo: Record<string, string>;
  status: string;
  publishAt: string | null;
  isLive: boolean;
  path: string;
  aiGeneratedAt?: string | null;
  draft: { updatedAt: string; updatedBy: string | null; liveTitle: string; liveSlug: string } | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  updatedAt: string;
  updatedBy: string | null;
  completeness: { percent: number; missing: string[] };
  sections: { id: string; type: string; isVisible: boolean; publishAt: string | null; unpublishAt: string | null; data: unknown }[];
  versions: { id: string; version: number; createdAt: string; createdBy: string | null }[];
}
interface PageData {
  id: string;
  systemKey: string | null;
  template: string;
  requiresReview: boolean;
  aiAvailable: boolean;
  locales: string[];
  translations: Record<string, Translation>;
}
interface Draft {
  title: string;
  slug: string;
  summary: string;
  seo: { title: string; description: string; canonical: string; ogTitle: string; ogDescription: string; ogImage: string; robots: string };
  sections: SectionDraft[];
}

const LANG: Record<string, string> = { nl: "Nederlands", en: "English" };
const MISSING: Record<string, string> = { title: "Title", slug: "Address", seoTitle: "SEO title", seoDescription: "SEO description", content: "Content" };

const toDraft = (t: Translation | undefined): Draft => ({
  title: t?.title ?? "",
  slug: t?.slug ?? "",
  summary: t?.summary ?? "",
  seo: { title: "", description: "", canonical: "", ogTitle: "", ogDescription: "", ogImage: "", robots: "index,follow", ...(t?.seo ?? {}) },
  sections: (t?.sections ?? []).map((s) => ({ key: s.id, type: s.type, isVisible: s.isVisible, publishAt: s.publishAt, unpublishAt: s.unpublishAt, data: s.data })),
});

export default function PageEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const router = useRouter();
  const [page, setPage] = useState<PageData | null>(null);
  const [locale, setLocale] = useState("nl");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");
  const [preview, setPreview] = useState<{ version: number; snapshot: any } | null>(null);

  const load = useCallback(async (keepLocale?: string) => {
    const p = await api<PageData>(`/admin/pages/${id}`);
    setPage(p);
    const l = keepLocale ?? (p.translations.nl ? "nl" : Object.keys(p.translations)[0] ?? "nl");
    setLocale(l);
    setDraft(p.translations[l] ? toDraft(p.translations[l]) : null);
    setDirty(false);
  }, [id]);

  useEffect(() => {
    load().catch((e) => setError(errorText(e)));
  }, [load]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const t = page?.translations[locale];
  // Live versions can be edited by every editor: changes are staged as a draft until a publisher publishes them.
  const readOnly = !can("pages.edit");
  const isHome = page?.systemKey === "home";

  const switchLocale = (l: string) => {
    if (dirty && !confirm("You have unsaved changes in this language. Discard them?")) return;
    setLocale(l);
    setDraft(page?.translations[l] ? toDraft(page.translations[l]) : null);
    setDirty(false);
    setError("");
  };

  const change = (patch: Partial<Draft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setDirty(true);
  };

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      const r = await api<{ version?: number; staged?: boolean }>(`/admin/pages/${id}/translations/${locale}`, {
        method: "PUT",
        body: { title: draft.title, slug: draft.slug, summary: draft.summary, seo: draft.seo, sections: draft.sections.map(({ key: _k, ...s }) => s) },
      });
      toast(r.staged ? `Draft saved. The live ${LANG[locale] ?? locale} page is unchanged until the changes are published.` : `Saved ${LANG[locale] ?? locale} version (v${r.version})`);
      await load(locale);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const transition = async (to: string, publishAt?: string) => {
    if (dirty) return setError("Save your changes first.");
    setBusy(true);
    setError("");
    try {
      await api(`/admin/pages/${id}/translations/${locale}/transition`, { body: { to, ...(publishAt ? { publishAt } : {}) } });
      toast(`${LANG[locale] ?? locale}: ${to.replace("_", " ").toLowerCase()}`);
      setScheduleOpen(false);
      await load(locale);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const approve = async () => {
    if (dirty) return setError("Save your changes first.");
    try {
      await api(`/admin/pages/${id}/translations/${locale}/approve`, { method: "POST" });
      toast("Content approved");
      await load(locale);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const viewVersion = async (version: number) => {
    try {
      const v = await api(`/admin/pages/${id}/translations/${locale}/versions/${version}`);
      setPreview({ version, snapshot: v.snapshot });
    } catch (e) {
      toast(errorText(e), true);
    }
  };

  const restore = async (version: number) => {
    if (!confirm(`Restore version ${version}? The current content is kept as a version too.`)) return;
    try {
      await api(`/admin/pages/${id}/translations/${locale}/versions/${version}/restore`, { method: "POST" });
      toast(`Restored version ${version}`);
      setPreview(null);
      await load(locale);
    } catch (e) {
      toast(errorText(e), true);
    }
  };

  const createTranslation = (copyFrom?: string) => {
    const src = copyFrom ? page?.translations[copyFrom] : undefined;
    const d = toDraft(src);
    setDraft({ ...d, title: "", slug: isHome ? "" : "", sections: d.sections.map((s) => ({ ...s, key: `copy-${s.key}` })) });
    setDirty(true);
  };

  const remove = async () => {
    if (!confirm("Delete this page in all languages? It is archived and can be restored by a developer from the audit log.")) return;
    try {
      await api(`/admin/pages/${id}`, { method: "DELETE" });
      router.push("/admin/pages");
    } catch (e) {
      toast(errorText(e), true);
    }
  };

  const changeTemplate = async (template: string) => {
    try {
      await api(`/admin/pages/${id}`, { method: "PUT", body: { template, sortOrder: 0 } });
      toast("Page type updated");
      await load(locale);
    } catch (e) {
      toast(errorText(e), true);
    }
  };

  const draftAction = async (kind: "publish" | "discard") => {
    if (dirty) return setError("Save your changes first.");
    if (kind === "discard" && !confirm("Discard the draft? The live page stays as it is.")) return;
    setBusy(true);
    setError("");
    try {
      if (kind === "publish") await api(`/admin/pages/${id}/translations/${locale}/draft/publish`, { method: "POST" });
      else await api(`/admin/pages/${id}/translations/${locale}/draft`, { method: "DELETE" });
      toast(kind === "publish" ? "Changes are live" : "Draft discarded");
      await load(locale);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const aiDraft = async () => {
    const from = page?.locales.find((l) => l !== locale && page.translations[l]);
    if (!from) return setError("Write another language version first.");
    const exists = Boolean(page?.translations[locale]);
    if (dirty) return setError("Save your changes first.");
    if (exists && !confirm(`Replace the ${LANG[locale] ?? locale} content with an AI translation of the ${LANG[from] ?? from} version? ${t?.isLive ? "It is saved as a draft; the live page stays as it is." : "You can still edit everything before publishing."}`)) return;
    setBusy(true);
    setError("");
    try {
      await api(`/admin/pages/${id}/translations/${locale}/ai-translate`, { body: { from, overwrite: exists } });
      toast("AI draft ready. Check every sentence before publishing.");
      await load(locale);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const reviewCurrent = useMemo(() => {
    if (!t?.reviewedAt) return false;
    const last = t.draft?.updatedAt ?? t.versions[0]?.createdAt ?? t.updatedAt;
    return new Date(t.reviewedAt) >= new Date(last);
  }, [t]);

  if (error && !page) return <Alert tone="danger">{error}</Alert>;
  if (!page) return <SkeletonRows rows={8} />;

  const title = isHome ? "Homepage" : page.translations.nl?.title ?? Object.values(page.translations)[0]?.title ?? "Page";

  return (
    <>
      <div className="page-header">
        <div>
          <p className="small"><a href="/admin/pages">← All pages</a></p>
          <h1>{title}</h1>
          <p>
            {page.requiresReview ? "Legal/medical page: needs approval by a Medical Content Reviewer before publishing. " : ""}
            Each language is saved and published separately.
          </p>
        </div>
        <div className="btn-row">
          {can("pages.manage") && !page.systemKey ? (
            <select aria-label="Page type" value={page.template} onChange={(e) => changeTemplate(e.target.value)} style={{ width: "auto" }}>
              <option value="default">Standard page</option>
              <option value="service">Service page</option>
              <option value="landing">Landing page</option>
              <option value="legal">Legal page</option>
              <option value="medical">Medical / regulatory page</option>
            </select>
          ) : null}
          {can("pages.delete") && !page.systemKey ? <button className="btn btn-danger" onClick={remove}>Delete page</button> : null}
        </div>
      </div>

      <Tabs
        label="Language versions"
        active={locale}
        onChange={switchLocale}
        tabs={page.locales.map((l) => ({
          id: l,
          label: (
            <>
              {LANG[l] ?? l}
              <StatusBadge status={page.translations[l]?.status} />
              {page.translations[l] ? <span className="muted small">{page.translations[l]!.completeness.percent}%</span> : null}
            </>
          ),
        }))}
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}

      {!draft ? (
        <div className="card">
          <h2>No {LANG[locale] ?? locale} version yet</h2>
          <p className="muted">Create this language version. It starts as a draft and does not affect the other languages.</p>
          {can("pages.edit") ? (
            <div className="btn-row">
              <button className="btn btn-primary" onClick={() => createTranslation()}>Start empty</button>
              {Object.keys(page.translations).map((l) => (
                <button key={l} className="btn btn-secondary" onClick={() => createTranslation(l)}>Copy sections from {LANG[l] ?? l} (to translate)</button>
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="split">
          <div>
            {t?.aiGeneratedAt ? <Alert tone="warning"><strong>Machine translation.</strong> This text was drafted by AI on {fmtDate(t.aiGeneratedAt)}. Check every sentence (and medical details with a reviewer) before publishing; the note disappears when you save.</Alert> : null}
            {t?.draft ? (
              <Alert tone="warning">
                <strong>Unpublished changes.</strong> {t.draft.updatedBy ?? "Someone"} changed this live page on {fmtDate(t.draft.updatedAt)}. Visitors still see the live version{t.draft.liveTitle !== t.title ? ` (“${t.draft.liveTitle}”)` : ""}{t.draft.liveSlug !== t.slug ? `; publishing moves it to a new address and adds a redirect` : ""}.
              </Alert>
            ) : t?.isLive && !readOnly ? (
              <Alert tone="info">This version is live. Your changes are saved as a draft and go live when a publisher publishes them.</Alert>
            ) : null}
            <section className="card" aria-labelledby="basics">
              <h2 id="basics">Basics</h2>
              <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
                <TextField label="Title" value={draft.title} onChange={(title) => change({ title })} max={160} required />
                {!isHome ? (
                  <TextField label="Address (slug)" value={draft.slug} onChange={(slug) => change({ slug: slug.toLowerCase() })} hint={`Public address: /${locale}/${draft.slug || "…"}. Use lower-case letters, numbers, hyphens and /.`} required />
                ) : null}
                <TextField label="Introduction (shown under the title)" value={draft.summary} onChange={(summary) => change({ summary })} max={400} multiline rows={2} />
              </fieldset>
            </section>
            <section className="card" aria-labelledby="content">
              <div className="card-head">
                <h2 id="content">Content sections</h2>
                <span className="muted small">Drag sections or use ↑ ↓ to reorder</span>
              </div>
              <SectionEditor sections={draft.sections} onChange={(sections) => change({ sections })} locale={locale} readOnly={readOnly} />
            </section>
            <section className="card" aria-labelledby="seo">
              <h2 id="seo">Search engines &amp; sharing</h2>
              <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
                <TextField label="SEO title" value={draft.seo.title} onChange={(title) => change({ seo: { ...draft.seo, title } })} max={70} hint="Shown in search results. About 50–60 characters." />
                <TextField label="Meta description" value={draft.seo.description} onChange={(description) => change({ seo: { ...draft.seo, description } })} max={170} multiline rows={2} hint="About 140–160 characters. No medical claims." />
                <details>
                  <summary className="small" style={{ cursor: "pointer", fontWeight: 600, marginBottom: 12 }}>Advanced</summary>
                  <TextField label="Canonical URL (optional)" value={draft.seo.canonical} onChange={(canonical) => change({ seo: { ...draft.seo, canonical } })} hint="Leave empty to use this page's own address." />
                  <div className="grid grid-2">
                    <TextField label="Social title" value={draft.seo.ogTitle} onChange={(ogTitle) => change({ seo: { ...draft.seo, ogTitle } })} max={90} />
                    <TextField label="Social image URL" value={draft.seo.ogImage} onChange={(ogImage) => change({ seo: { ...draft.seo, ogImage } })} />
                  </div>
                  <TextField label="Social description" value={draft.seo.ogDescription} onChange={(ogDescription) => change({ seo: { ...draft.seo, ogDescription } })} max={200} multiline rows={2} />
                  <SelectField label="Indexing" value={draft.seo.robots} onChange={(robots) => change({ seo: { ...draft.seo, robots } })} options={[
                    { value: "index,follow", label: "Index this page (default)" },
                    { value: "noindex,follow", label: "Do not index, follow links" },
                    { value: "noindex,nofollow", label: "Do not index, do not follow links" },
                  ]} />
                </details>
              </fieldset>
            </section>
          </div>

          <aside style={{ position: "sticky", top: 80 }}>
            <section className="card" aria-labelledby="pub">
              <h2 id="pub">Publication</h2>
              <p style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <StatusBadge status={t?.status ?? "DRAFT"} />
                {t?.status === "SCHEDULED" && t.publishAt ? <span className="small muted">from {fmtDate(t.publishAt)}</span> : null}
              </p>
              {t?.isLive ? <p className="small"><a href={t.path} target="_blank" rel="noopener">View live page ↗</a></p> : null}
              {t ? <p className="small muted">Last saved {fmtDate(t.updatedAt)}{t.updatedBy ? ` by ${t.updatedBy}` : ""}</p> : null}

              {t && t.completeness.missing.length ? (
                <Alert tone="warning">Incomplete: {t.completeness.missing.map((m) => MISSING[m] ?? m).join(", ")}</Alert>
              ) : null}

              <div style={{ display: "grid", gap: 8 }}>
                {!readOnly ? (
                  <button className="btn btn-primary" onClick={save} disabled={busy || !dirty}>{busy ? "Saving…" : dirty ? (t?.isLive ? "Save draft" : "Save changes") : "Saved"}</button>
                ) : null}
                {t?.draft && can("pages.publish") ? <button className="btn btn-success" disabled={busy || dirty || (page.requiresReview && !reviewCurrent)} onClick={() => draftAction("publish")}>Publish changes</button> : null}
                {t?.draft && can("pages.edit") ? <button className="btn btn-ghost" disabled={busy} onClick={() => draftAction("discard")}>Discard draft</button> : null}
                {page.aiAvailable && can("pages.edit") ? <button className="btn btn-ghost" disabled={busy} onClick={aiDraft}>Draft with AI from another language</button> : null}
                {t && t.status === "DRAFT" ? <button className="btn btn-secondary" disabled={busy} onClick={() => transition("IN_REVIEW")}>Submit for review</button> : null}
                {t && can("pages.publish") && ["DRAFT", "IN_REVIEW", "SCHEDULED"].includes(t.status) ? (
                  <>
                    <button className="btn btn-success" disabled={busy || (page.requiresReview && !reviewCurrent)} onClick={() => transition("PUBLISHED")}>Publish now</button>
                    {t.status !== "SCHEDULED" ? <button className="btn btn-secondary" disabled={busy || (page.requiresReview && !reviewCurrent)} onClick={() => setScheduleOpen(true)}>Schedule…</button> : null}
                  </>
                ) : null}
                {t && can("pages.publish") && ["PUBLISHED", "SCHEDULED", "IN_REVIEW"].includes(t.status) ? (
                  <button className="btn btn-secondary" disabled={busy} onClick={() => transition("DRAFT")}>{t.status === "PUBLISHED" ? "Unpublish (back to draft)" : "Back to draft"}</button>
                ) : null}
                {t && can("pages.archive") && ["DRAFT", "PUBLISHED"].includes(t.status) && !page.systemKey ? (
                  <button className="btn btn-danger" disabled={busy} onClick={() => transition("ARCHIVED")}>Archive this language</button>
                ) : null}
                {t?.status === "ARCHIVED" ? <button className="btn btn-secondary" onClick={() => transition("DRAFT")}>Restore to draft</button> : null}
              </div>
            </section>

            {page.requiresReview && t ? (
              <section className="card" aria-labelledby="rev">
                <h2 id="rev">Medical / legal review</h2>
                {reviewCurrent ? (
                  <Alert tone="success">Approved {fmtDate(t.reviewedAt)}{t.reviewedBy ? ` by ${t.reviewedBy}` : ""}.</Alert>
                ) : (
                  <Alert tone="warning">{t.reviewedAt ? "Changed since the last approval. A new review is required." : "Not reviewed yet."}</Alert>
                )}
                {can("pages.approve") && !reviewCurrent ? <button className="btn btn-secondary" style={{ width: "100%" }} onClick={approve}>Approve this version</button> : null}
              </section>
            ) : null}

            {t ? (
              <section className="card" aria-labelledby="ver">
                <h2 id="ver">Version history</h2>
                <ul style={{ listStyle: "none", padding: 0, margin: 0, maxHeight: 280, overflowY: "auto" }}>
                  {t.versions.map((v, i) => (
                    <li key={v.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "6px 0", borderBottom: "1px solid var(--color-border)" }}>
                      <span className="small">
                        <strong>v{v.version}</strong>{i === 0 ? " (current)" : ""}<br />
                        <span className="muted">{fmtDate(v.createdAt)}{v.createdBy ? ` · ${v.createdBy}` : ""}</span>
                      </span>
                      <button className="btn btn-ghost btn-sm" onClick={() => viewVersion(v.version)}>View</button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </aside>
        </div>
      )}

      <Dialog open={scheduleOpen} onClose={() => setScheduleOpen(false)} title="Schedule publication" footer={<>
        <button className="btn btn-secondary" onClick={() => setScheduleOpen(false)}>Cancel</button>
        <button className="btn btn-primary" disabled={!scheduleAt} onClick={() => transition("SCHEDULED", new Date(scheduleAt).toISOString())}>Schedule</button>
      </>}>
        <div className="field">
          <label htmlFor="sched">Publish at (your local time)</label>
          <input id="sched" type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} />
        </div>
      </Dialog>

      <Dialog open={Boolean(preview)} onClose={() => setPreview(null)} title={`Version ${preview?.version}`} wide footer={
        <>
          <button className="btn btn-secondary" onClick={() => setPreview(null)}>Close</button>
          {preview && !readOnly ? <button className="btn btn-primary" onClick={() => restore(preview.version)}>Restore this version</button> : null}
        </>
      }>
        {preview ? (
          <div>
            <p><strong>Title:</strong> {preview.snapshot.title}</p>
            <p><strong>Address:</strong> /{locale}/{preview.snapshot.slug}</p>
            <p><strong>SEO title:</strong> {preview.snapshot.seo?.title || "—"}</p>
            <p><strong>Sections ({preview.snapshot.sections.length}):</strong></p>
            <ol>
              {preview.snapshot.sections.map((s: any, i: number) => (
                <li key={i}>{s.type}{s.isVisible ? "" : " (hidden)"}: {s.data?.title || s.data?.slides?.[0]?.title || ""}</li>
              ))}
            </ol>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
