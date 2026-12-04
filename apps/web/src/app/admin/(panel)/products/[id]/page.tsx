"use client";
import { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { MediaBrowser, type MediaItem } from "@/components/admin/MediaPicker";
import { ProductPicker } from "@/components/admin/ProductPicker";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import { AVAIL_LABEL, DOC_TYPE_LABEL, RELATION_LABEL } from "@/components/admin/catalogue-constants";
import { Alert, Checkbox, Dialog, fmtDate, SelectField, SkeletonRows, StatusBadge, Tabs, TextField, useToast } from "@/components/admin/ui";

interface Tr {
  name: string; slug: string; shortDescription: string | null; fullDescription: string | null; keyFeatures: string[] | null;
  intendedUse: string | null; safetyInfo: string | null; warrantyInfo: string | null; seo: { title?: string; description?: string; robots?: string } | null;
  status: string; isLive: boolean; path: string; updatedAt: string; completeness: { percent: number; missing: string[] };
}
interface Product {
  id: string; manufacturerId: string; categoryId: string; modelNumber: string | null; sku: string | null; udiDi: string | null;
  availability: string; availabilityMode: "MANUAL" | "INVENTORY"; isCatalogueListed: boolean; saleEnabled: boolean; rentalEnabled: boolean;
  maintenanceEnabled: boolean; isFeatured: boolean; sortOrder: number; lowStockThreshold: number | null; needsVerification: boolean; deletedAt: string | null;
  locales: string[]; translations: Record<string, Tr>;
  images: { mediaId: string; isPrimary: boolean; small?: string }[];
  documents: { documentId: string; type: string; title: Record<string, string>; locale: string | null; status: string; file: { url: string; sizeBytes: number } | null; versions: number }[];
  attributes: { attributeId: string; valueNumber: number | null; valueText: string | null; valueBool: boolean | null; sourceDocId: string | null; verifiedAt: string | null }[];
  related: { productId: string; type: string; name: string }[];
}
interface Attr { id: string; key: string; dataType: string; unit: string | null; group: string; labels: Record<string, string> }
interface Doc { id: string; type: string; title: Record<string, string>; status: string; visibility: string }

const LANG: Record<string, string> = { nl: "Nederlands", en: "English" };
const MISSING: Record<string, string> = { name: "Name", slug: "Address", shortDescription: "Short description", seoTitle: "SEO title", seoDescription: "SEO description", image: "Image", translation: "Translation" };

const emptyTr = (): Omit<Tr, "status" | "isLive" | "path" | "updatedAt" | "completeness"> => ({ name: "", slug: "", shortDescription: "", fullDescription: "", keyFeatures: [], intendedUse: "", safetyInfo: "", warrantyInfo: "", seo: { title: "", description: "", robots: "index,follow" } });

export default function ProductEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const router = useRouter();
  const [p, setP] = useState<Product | null>(null);
  const [tab, setTab] = useState("general");
  const [locale, setLocale] = useState("nl");
  const [core, setCore] = useState<Partial<Product>>({});
  const [tr, setTr] = useState<ReturnType<typeof emptyTr> | null>(null);
  const [cats, setCats] = useState<{ id: string; name: string }[]>([]);
  const [makers, setMakers] = useState<{ id: string; name: string }[]>([]);
  const [attrs, setAttrs] = useState<Attr[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [specs, setSpecs] = useState<Record<string, { value: string; sourceDocId: string; verified: boolean }>>({});
  const [pickImage, setPickImage] = useState(false);
  const [docDialog, setDocDialog] = useState<null | { mode: "new" } | { mode: "version"; documentId: string }>(null);
  const [docForm, setDocForm] = useState({ type: "MANUAL", locale: "", titleNl: "", titleEn: "", mediaId: "", mediaName: "", notes: "" });
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const d = await api<Product>(`/admin/products/${id}`);
    setP(d);
    setCore(d);
    setSpecs(Object.fromEntries(d.attributes.map((a) => [a.attributeId, { value: String(a.valueNumber ?? a.valueBool ?? a.valueText ?? ""), sourceDocId: a.sourceDocId ?? "", verified: Boolean(a.verifiedAt) }])));
    return d;
  }, [id]);

  useEffect(() => {
    load().then((d) => setTr(d.translations.nl ? { ...emptyTr(), ...d.translations.nl } as never : null)).catch((e) => setError(errorText(e)));
    api<{ items: { id: string; translations: Record<string, { name: string }> }[] }>("/admin/categories").then((r) => setCats(r.items.map((c) => ({ id: c.id, name: c.translations.nl?.name ?? Object.values(c.translations)[0]?.name ?? "?" }))));
    api<{ items: { id: string; name: string }[] }>("/admin/manufacturers").then((r) => setMakers(r.items));
    api<{ items: Attr[] }>("/admin/attributes").then((r) => setAttrs(r.items));
    api<{ items: Doc[] }>("/admin/documents?pageSize=100").then((r) => setDocs(r.items));
  }, [load]);

  if (!p) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={8} />;
  const t = p.translations[locale];
  const name = p.translations.nl?.name ?? Object.values(p.translations)[0]?.name ?? "Product";
  const manage = can("products.manage");
  const trReadOnly = (t?.isLive && !can("products.publish")) || !can("products.edit");

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setError("");
    try {
      await fn();
      toast(ok);
      const d = await load();
      if (d.translations[locale]) setTr({ ...emptyTr(), ...d.translations[locale] } as never);
    } catch (e) {
      setError(errorText(e));
    }
  };

  const switchLocale = (l: string) => {
    setLocale(l);
    setTr(p.translations[l] ? ({ ...emptyTr(), ...p.translations[l] } as never) : null);
  };

  const saveCore = () => run(() => api(`/admin/products/${id}`, { method: "PUT", body: {
    manufacturerId: core.manufacturerId, categoryId: core.categoryId, modelNumber: core.modelNumber || null, sku: core.sku || null, udiDi: core.udiDi || null,
    availability: core.availability, availabilityMode: core.availabilityMode, isCatalogueListed: core.isCatalogueListed, saleEnabled: core.saleEnabled,
    rentalEnabled: core.rentalEnabled, maintenanceEnabled: core.maintenanceEnabled, isFeatured: core.isFeatured, sortOrder: Number(core.sortOrder) || 0,
    lowStockThreshold: core.lowStockThreshold === null || core.lowStockThreshold === undefined || String(core.lowStockThreshold) === "" ? null : Number(core.lowStockThreshold),
  } }), "Product saved");

  const saveTr = () => tr && run(() => api(`/admin/products/${id}/translations/${locale}`, { method: "PUT", body: {
    ...tr, shortDescription: tr.shortDescription ?? "", fullDescription: tr.fullDescription ?? "", intendedUse: tr.intendedUse ?? "", safetyInfo: tr.safetyInfo ?? "", warrantyInfo: tr.warrantyInfo ?? "",
    keyFeatures: (tr.keyFeatures ?? []).filter(Boolean), seo: { title: tr.seo?.title ?? "", description: tr.seo?.description ?? "", robots: tr.seo?.robots ?? "index,follow" },
  } }), `${LANG[locale] ?? locale} content saved`);

  const transition = (to: string) => run(() => api(`/admin/products/${id}/translations/${locale}/transition`, { body: { to } }), `${LANG[locale] ?? locale}: ${to.toLowerCase().replace("_", " ")}`);
  const saveImages = (images: { mediaId: string; isPrimary: boolean }[]) => run(() => api(`/admin/products/${id}/images`, { method: "PUT", body: { images } }), "Images saved");
  const saveDocs = (documentIds: string[]) => run(() => api(`/admin/products/${id}/documents`, { method: "PUT", body: { documentIds } }), "Documents saved");
  const saveRelated = (related: { productId: string; type: string }[]) => run(() => api(`/admin/products/${id}/related`, { method: "PUT", body: { related } }), "Related products saved");
  const saveSpecs = () => run(() => api(`/admin/products/${id}/specs`, { method: "PUT", body: {
    specs: Object.entries(specs).filter(([, s]) => s.value !== "").map(([attributeId, s]) => {
      const a = attrs.find((x) => x.id === attributeId)!;
      return { attributeId, value: a.dataType === "BOOLEAN" ? s.value === "true" : s.value, sourceDocId: s.sourceDocId || null, verified: s.verified };
    }),
  } }), "Specifications saved");

  const submitDoc = async () => {
    if (!docDialog) return;
    if (docDialog.mode === "new") {
      await run(async () => {
        const r = await api<{ id: string }>("/admin/documents", { body: { type: docForm.type, visibility: "PUBLIC", locale: docForm.locale || null, status: "PUBLISHED", title: { nl: docForm.titleNl, en: docForm.titleEn }, mediaId: docForm.mediaId } });
        await api(`/admin/products/${id}/documents`, { method: "PUT", body: { documentIds: [...p.documents.map((d) => d.documentId), r.id] } });
        setDocs((d) => [...d, { id: r.id, type: docForm.type, title: { nl: docForm.titleNl, en: docForm.titleEn }, status: "PUBLISHED", visibility: "PUBLIC" }]);
      }, "Document added");
    } else {
      await run(() => api(`/admin/documents/${docDialog.documentId}/versions`, { body: { mediaId: docForm.mediaId, notes: docForm.notes } }), "New version uploaded");
    }
    setDocDialog(null);
  };

  const missingVerificationSources = Object.values(specs).some((s) => s.verified && !s.sourceDocId);

  return (
    <>
      <div className="page-header">
        <div>
          <p className="small"><a href="/admin/products">← All products</a></p>
          <h1>{name}</h1>
          <p>{makers.find((m) => m.id === p.manufacturerId)?.name}{p.modelNumber ? ` · ${p.modelNumber}` : ""}{!p.isCatalogueListed ? " · repair-only (not in the public catalogue)" : ""}</p>
        </div>
        <div className="btn-row">
          {can("inventory.view") ? <a className="btn btn-primary" href={`/admin/assignments/products/${id}`}>Units &amp; assign to customer</a> : null}
          {can("products.create") ? <button className="btn btn-secondary" onClick={async () => { try { const r = await api<{ id: string }>(`/admin/products/${id}/duplicate`, { method: "POST" }); router.push(`/admin/products/${r.id}`); } catch (e) { toast(errorText(e), true); } }}>Duplicate</button> : null}
          {p.deletedAt
            ? can("products.restore") ? <button className="btn btn-secondary" onClick={() => run(() => api(`/admin/products/${id}/restore`, { method: "POST" }), "Restored as draft")}>Restore</button> : null
            : can("products.delete") ? <button className="btn btn-danger" onClick={() => { if (confirm("Delete this product? It can be restored later.")) run(() => api(`/admin/products/${id}`, { method: "DELETE" }), "Product deleted"); }}>Delete</button> : null}
        </div>
      </div>
      {p.deletedAt ? <Alert tone="danger">Deleted {fmtDate(p.deletedAt)}. Restore it to edit or publish.</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <div className="split">
        <div>
          <Tabs label="Product sections" active={tab} onChange={setTab} tabs={[
            { id: "general", label: "General" }, { id: "content", label: "Content (per language)" }, { id: "images", label: `Images (${p.images.length})` },
            { id: "documents", label: `Documents (${p.documents.length})` }, { id: "specs", label: "Specifications" }, { id: "related", label: `Related (${p.related.length})` },
          ]} />

          {tab === "general" ? (
            <section className="card">
              <fieldset disabled={!manage} style={{ border: 0, padding: 0, margin: 0 }}>
                {!manage ? <Alert tone="info">Only Product Managers can change these language-neutral fields.</Alert> : null}
                <div className="grid grid-2">
                  <SelectField label="Manufacturer" value={core.manufacturerId ?? ""} onChange={(v) => setCore({ ...core, manufacturerId: v })} options={makers.map((m) => ({ value: m.id, label: m.name }))} />
                  <SelectField label="Category" value={core.categoryId ?? ""} onChange={(v) => setCore({ ...core, categoryId: v })} options={cats.map((c) => ({ value: c.id, label: c.name }))} />
                  <TextField label="Model number" value={core.modelNumber ?? ""} onChange={(v) => setCore({ ...core, modelNumber: v })} />
                  <TextField label="SKU" value={core.sku ?? ""} onChange={(v) => setCore({ ...core, sku: v })} hint="Unique. Used to match CSV imports." />
                  <TextField label="UDI-DI (optional)" value={core.udiDi ?? ""} onChange={(v) => setCore({ ...core, udiDi: v })} />
                  <TextField label="Display order" type="number" value={String(core.sortOrder ?? 0)} onChange={(v) => setCore({ ...core, sortOrder: Number(v) })} />
                </div>
                <h3>Availability</h3>
                <div className="grid grid-3">
                  <SelectField label="Source" value={core.availabilityMode ?? "MANUAL"} onChange={(v) => setCore({ ...core, availabilityMode: v as Product["availabilityMode"] })} options={[{ value: "MANUAL", label: "Set manually" }, { value: "INVENTORY", label: "Derive from inventory units" }]} />
                  {core.availabilityMode === "INVENTORY" ? (
                    <TextField label="Low-stock threshold" type="number" value={String(core.lowStockThreshold ?? 2)} onChange={(v) => setCore({ ...core, lowStockThreshold: Number(v) })} hint="At or below this number of available units: 'Limited stock'." />
                  ) : (
                    <SelectField label="Public availability" value={core.availability ?? "ON_REQUEST"} onChange={(v) => setCore({ ...core, availability: v })} options={Object.entries(AVAIL_LABEL).map(([value, label]) => ({ value, label }))} />
                  )}
                  {core.availabilityMode === "INVENTORY" ? <div className="field"><span className="label">Current</span><span>{AVAIL_LABEL[p.availability]} · <a href={`/admin/inventory?productId=${id}`}>manage units</a></span></div> : null}
                </div>
                <h3>Offer</h3>
                <div className="grid grid-2">
                  <Checkbox label="Available for purchase" checked={Boolean(core.saleEnabled)} onChange={(v) => setCore({ ...core, saleEnabled: v })} />
                  <Checkbox label="Available for rental" checked={Boolean(core.rentalEnabled)} onChange={(v) => setCore({ ...core, rentalEnabled: v })} />
                  <Checkbox label="We maintain / repair this model" checked={Boolean(core.maintenanceEnabled)} onChange={(v) => setCore({ ...core, maintenanceEnabled: v })} hint="Listed under supported equipment." />
                  <Checkbox label="Show in the public catalogue" checked={Boolean(core.isCatalogueListed)} onChange={(v) => setCore({ ...core, isCatalogueListed: v })} hint="Off = repair-only model." />
                  <Checkbox label="Featured" checked={Boolean(core.isFeatured)} onChange={(v) => setCore({ ...core, isFeatured: v })} hint="Shown in 'featured products' sections." />
                </div>
                {manage ? <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={saveCore}>Save</button> : null}
              </fieldset>
            </section>
          ) : null}

          {tab === "content" ? (
            <>
              <Tabs label="Languages" active={locale} onChange={switchLocale} tabs={p.locales.map((l) => ({ id: l, label: <>{LANG[l] ?? l} <StatusBadge status={p.translations[l]?.status} /></> }))} />
              {!tr ? (
                <section className="card">
                  <p>No {LANG[locale] ?? locale} version yet.</p>
                  {can("products.edit") ? <button className="btn btn-primary" onClick={() => { const src = p.translations.nl ?? Object.values(p.translations)[0]; setTr({ ...emptyTr(), slug: src?.slug ?? "" }); }}>Create {LANG[locale] ?? locale} version</button> : null}
                </section>
              ) : (
                <section className="card">
                  {trReadOnly && t?.isLive ? <Alert tone="info">This language version is live. Only publishers can change it.</Alert> : null}
                  <fieldset disabled={trReadOnly} style={{ border: 0, padding: 0, margin: 0 }}>
                    <div className="grid grid-2">
                      <TextField label="Name" value={tr.name} onChange={(v) => setTr({ ...tr, name: v })} max={160} required />
                      <TextField label="Address (slug)" value={tr.slug} onChange={(v) => setTr({ ...tr, slug: v.toLowerCase() })} hint={`/${locale}/${locale === "nl" ? "producten" : "products"}/${tr.slug}`} required />
                    </div>
                    <TextField label="Short description (cards, search results)" value={tr.shortDescription ?? ""} onChange={(v) => setTr({ ...tr, shortDescription: v })} max={300} multiline rows={2} />
                    <RichTextEditor label="Full description" value={tr.fullDescription ?? ""} onChange={(v) => setTr({ ...tr, fullDescription: v })} />
                    <TextField label="Key features (one per line)" value={(tr.keyFeatures ?? []).join("\n")} onChange={(v) => setTr({ ...tr, keyFeatures: v.split("\n") })} multiline rows={4} hint="Only manufacturer-verified features. No medical claims." />
                    <TextField label="Intended use" value={tr.intendedUse ?? ""} onChange={(v) => setTr({ ...tr, intendedUse: v })} multiline rows={2} hint="From the manufacturer's documentation." />
                    <TextField label="Safety information" value={tr.safetyInfo ?? ""} onChange={(v) => setTr({ ...tr, safetyInfo: v })} multiline rows={3} hint="Manufacturer-approved safety information only." />
                    <TextField label="Warranty" value={tr.warrantyInfo ?? ""} onChange={(v) => setTr({ ...tr, warrantyInfo: v })} multiline rows={2} />
                    <div className="grid grid-2">
                      <TextField label="SEO title" value={tr.seo?.title ?? ""} onChange={(v) => setTr({ ...tr, seo: { ...tr.seo, title: v } })} max={70} />
                      <TextField label="Meta description" value={tr.seo?.description ?? ""} onChange={(v) => setTr({ ...tr, seo: { ...tr.seo, description: v } })} max={170} />
                    </div>
                  </fieldset>
                  {!trReadOnly ? <button className="btn btn-primary" onClick={saveTr}>Save {LANG[locale] ?? locale} content</button> : null}
                </section>
              )}
            </>
          ) : null}

          {tab === "images" ? (
            <section className="card">
              <div className="card-head"><h2>Images</h2>{manage ? <button className="btn btn-primary btn-sm" onClick={() => setPickImage(true)}>Add image</button> : null}</div>
              {p.images.length === 0 ? <p className="muted">No images yet.</p> : (
                <div className="media-grid">
                  {p.images.map((img, i) => (
                    <div key={img.mediaId} className="media-tile" style={{ cursor: "default" }}>
                      <span className="media-thumb">{img.small ? <img src={img.small} alt="" /> : null}</span>
                      <span className="media-meta">
                        {img.isPrimary ? <span className="badge badge-success">Main image</span> : manage ? <button className="btn btn-ghost btn-sm" onClick={() => saveImages(p.images.map((x) => ({ mediaId: x.mediaId, isPrimary: x.mediaId === img.mediaId })))}>Make main</button> : null}
                        {manage ? (
                          <span className="btn-row" style={{ marginTop: 6 }}>
                            <button className="btn btn-ghost btn-sm" disabled={i === 0} aria-label="Move left" onClick={() => { const n = [...p.images]; n.splice(i - 1, 0, n.splice(i, 1)[0]!); saveImages(n.map(({ mediaId, isPrimary }) => ({ mediaId, isPrimary }))); }}>←</button>
                            <button className="btn btn-ghost btn-sm" disabled={i === p.images.length - 1} aria-label="Move right" onClick={() => { const n = [...p.images]; n.splice(i + 1, 0, n.splice(i, 1)[0]!); saveImages(n.map(({ mediaId, isPrimary }) => ({ mediaId, isPrimary }))); }}>→</button>
                            <button className="btn btn-danger btn-sm" onClick={() => { const rest = p.images.filter((x) => x.mediaId !== img.mediaId); saveImages(rest.map((x, j) => ({ mediaId: x.mediaId, isPrimary: img.isPrimary ? j === 0 : x.isPrimary }))); }}>Remove</button>
                          </span>
                        ) : null}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <p className="muted small" style={{ marginTop: 12 }}>Alt text is managed per image in the media library. Use authentic manufacturer or company photos only.</p>
              <Dialog open={pickImage} onClose={() => setPickImage(false)} title="Add image" wide>
                <MediaBrowser type="image" onSelect={(m: MediaItem) => { saveImages([...p.images.map(({ mediaId, isPrimary }) => ({ mediaId, isPrimary })), { mediaId: m.id, isPrimary: p.images.length === 0 }]); setPickImage(false); }} />
              </Dialog>
            </section>
          ) : null}

          {tab === "documents" ? (
            <section className="card">
              <div className="card-head">
                <h2>Manuals &amp; documents</h2>
                {manage ? <button className="btn btn-primary btn-sm" onClick={() => { setDocForm({ type: "MANUAL", locale: "", titleNl: `Gebruiksaanwijzing ${name}`, titleEn: `User manual ${name}`, mediaId: "", mediaName: "", notes: "" }); setDocDialog({ mode: "new" }); }}>Upload document</button> : null}
              </div>
              {p.documents.length === 0 ? <p className="muted">No documents attached.</p> : (
                <div className="table-wrap">
                  <table className="data">
                    <thead><tr><th>Document</th><th>Type</th><th>Language</th><th>Version</th><th /></tr></thead>
                    <tbody>
                      {p.documents.map((d) => (
                        <tr key={d.documentId}>
                          <td>{d.file ? <a href={d.file.url} target="_blank" rel="noopener">{d.title.nl || d.title.en}</a> : d.title.nl}<div className="muted small">{d.file ? `${Math.round(d.file.sizeBytes / 1024)} KB` : ""} · {d.status.toLowerCase()}</div></td>
                          <td className="small">{DOC_TYPE_LABEL[d.type]}</td>
                          <td className="small">{d.locale?.toUpperCase() ?? "—"}</td>
                          <td className="small">v{d.versions}</td>
                          <td className="btn-row">
                            {manage ? <button className="btn btn-secondary btn-sm" onClick={() => { setDocForm({ ...docForm, mediaId: "", mediaName: "", notes: "" }); setDocDialog({ mode: "version", documentId: d.documentId }); }}>New version</button> : null}
                            {manage ? <button className="btn btn-danger btn-sm" onClick={() => saveDocs(p.documents.filter((x) => x.documentId !== d.documentId).map((x) => x.documentId))}>Detach</button> : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {manage && docs.filter((d) => !p.documents.some((x) => x.documentId === d.id)).length ? (
                <div className="field" style={{ marginTop: 16, maxWidth: 480 }}>
                  <label htmlFor="attach">Attach an existing document</label>
                  <select id="attach" value="" onChange={(e) => e.target.value && saveDocs([...p.documents.map((x) => x.documentId), e.target.value])}>
                    <option value="">Choose…</option>
                    {docs.filter((d) => !p.documents.some((x) => x.documentId === d.id)).map((d) => <option key={d.id} value={d.id}>{d.title.nl || d.title.en} ({DOC_TYPE_LABEL[d.type]})</option>)}
                  </select>
                </div>
              ) : null}
              <Dialog open={Boolean(docDialog)} onClose={() => setDocDialog(null)} title={docDialog?.mode === "version" ? "Upload new version" : "Upload document"} wide footer={<>
                <button className="btn btn-secondary" onClick={() => setDocDialog(null)}>Cancel</button>
                <button className="btn btn-primary" disabled={!docForm.mediaId || (docDialog?.mode === "new" && !docForm.titleNl && !docForm.titleEn)} onClick={submitDoc}>Save</button>
              </>}>
                {docDialog?.mode === "new" ? (
                  <div className="grid grid-2">
                    <SelectField label="Type" value={docForm.type} onChange={(type) => setDocForm({ ...docForm, type })} options={Object.entries(DOC_TYPE_LABEL).map(([value, label]) => ({ value, label }))} />
                    <SelectField label="Language of the document" value={docForm.locale} onChange={(l) => setDocForm({ ...docForm, locale: l })} options={[{ value: "", label: "Not specified / multilingual" }, { value: "nl", label: "Dutch" }, { value: "en", label: "English" }]} />
                    <TextField label="Title (NL)" value={docForm.titleNl} onChange={(titleNl) => setDocForm({ ...docForm, titleNl })} />
                    <TextField label="Title (EN)" value={docForm.titleEn} onChange={(titleEn) => setDocForm({ ...docForm, titleEn })} />
                  </div>
                ) : <TextField label="What changed? (optional)" value={docForm.notes} onChange={(notes) => setDocForm({ ...docForm, notes })} />}
                <p className="small"><strong>File:</strong> {docForm.mediaName || "choose or upload a PDF below"}</p>
                <MediaBrowser type="pdf" selectedId={docForm.mediaId} onSelect={(m) => setDocForm((f) => ({ ...f, mediaId: m.id, mediaName: m.originalName }))} />
              </Dialog>
            </section>
          ) : null}

          {tab === "specs" ? (
            <section className="card">
              <div className="card-head"><h2>Technical specifications</h2>{manage ? <button className="btn btn-primary btn-sm" disabled={missingVerificationSources} onClick={saveSpecs}>Save</button> : null}</div>
              <Alert tone="warning">Only values marked <strong>verified</strong> (with the manufacturer document they come from) are shown on the website. Never enter oxygen settings or values that are not in the manufacturer's documentation.</Alert>
              {missingVerificationSources ? <Alert tone="danger">Choose a source document for every verified value.</Alert> : null}
              <fieldset disabled={!manage} style={{ border: 0, padding: 0, margin: 0 }}>
                <div className="table-wrap">
                  <table className="data">
                    <thead><tr><th>Specification</th><th>Value</th><th>Source document</th><th>Verified</th></tr></thead>
                    <tbody>
                      {attrs.map((a) => {
                        const s = specs[a.id] ?? { value: "", sourceDocId: "", verified: false };
                        const set = (patch: Partial<typeof s>) => setSpecs({ ...specs, [a.id]: { ...s, ...patch } });
                        return (
                          <tr key={a.id}>
                            <td>{a.labels.en ?? a.key}<div className="muted small">{a.labels.nl}{a.unit ? ` · ${a.unit}` : ""}</div></td>
                            <td style={{ minWidth: 160 }}>
                              {a.dataType === "BOOLEAN" ? (
                                <select aria-label={a.labels.en} value={s.value} onChange={(e) => set({ value: e.target.value })}><option value="">—</option><option value="true">Yes</option><option value="false">No</option></select>
                              ) : (
                                <input type={a.dataType === "NUMBER" ? "text" : "text"} inputMode={a.dataType === "NUMBER" ? "decimal" : undefined} aria-label={a.labels.en} value={s.value} onChange={(e) => set({ value: e.target.value })} />
                              )}
                            </td>
                            <td style={{ minWidth: 200 }}>
                              <select aria-label={`Source for ${a.labels.en}`} value={s.sourceDocId} onChange={(e) => set({ sourceDocId: e.target.value })}>
                                <option value="">—</option>
                                {p.documents.map((d) => <option key={d.documentId} value={d.documentId}>{d.title.nl || d.title.en}</option>)}
                              </select>
                            </td>
                            <td><input type="checkbox" aria-label={`${a.labels.en} verified`} checked={s.verified} disabled={!s.value} onChange={(e) => set({ verified: e.target.checked })} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </fieldset>
              <p className="muted small" style={{ marginTop: 12 }}>Add specification types under <a href="/admin/attributes">Specifications</a>.</p>
            </section>
          ) : null}

          {tab === "related" ? (
            <section className="card">
              <h2>Related products</h2>
              {p.related.length ? (
                <ul style={{ paddingLeft: 18 }}>
                  {p.related.map((r) => (
                    <li key={r.productId} style={{ marginBottom: 8 }}>
                      {r.name} ·{" "}
                      <select aria-label={`Relation type for ${r.name}`} disabled={!manage} value={r.type} onChange={(e) => saveRelated(p.related.map((x) => ({ productId: x.productId, type: x.productId === r.productId ? e.target.value : x.type })))} style={{ width: "auto", minHeight: 34 }}>
                        {Object.entries(RELATION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>{" "}
                      {manage ? <button className="btn btn-danger btn-sm" onClick={() => saveRelated(p.related.filter((x) => x.productId !== r.productId).map(({ productId, type }) => ({ productId, type })))}>Remove</button> : null}
                    </li>
                  ))}
                </ul>
              ) : <p className="muted">None yet.</p>}
              {manage ? <ProductPicker label="Add related product" value={[]} exclude={id} max={1} onChange={(ids) => ids[0] && saveRelated([...p.related.map(({ productId, type }) => ({ productId, type })), { productId: ids[0], type: "RELATED" }])} /> : null}
            </section>
          ) : null}
        </div>

        <aside style={{ position: "sticky", top: 80 }}>
          <section className="card">
            <h2>Verification</h2>
            {p.needsVerification ? (
              <Alert tone="warning">Not verified. The product cannot be published until a Product Manager has checked its name, category and data against the manufacturer's documentation.</Alert>
            ) : <Alert tone="success">Verified. The product can be published.</Alert>}
            {can("products.approve") ? (
              p.needsVerification
                ? <button className="btn btn-secondary" style={{ width: "100%" }} onClick={() => { if (confirm("Confirm the product data has been checked against manufacturer documentation?")) run(() => api(`/admin/products/${id}/verify`, { body: { verified: true } }), "Marked as verified"); }}>Mark as verified</button>
                : <button className="btn btn-ghost" style={{ width: "100%" }} onClick={() => { if (confirm("Withdraw verification? The product goes offline in every language.")) run(() => api(`/admin/products/${id}/verify`, { body: { verified: false } }), "Verification withdrawn"); }}>Withdraw verification</button>
            ) : null}
          </section>
          <section className="card">
            <h2>Publication</h2>
            {p.locales.map((l) => {
              const x = p.translations[l];
              return (
                <div key={l} style={{ borderBottom: "1px solid var(--color-border)", padding: "10px 0" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong>{LANG[l] ?? l}</strong>
                    <StatusBadge status={x?.status} />
                  </div>
                  {x ? (
                    <>
                      {x.completeness.missing.length ? <p className="small muted" style={{ margin: "6px 0" }}>Missing: {x.completeness.missing.map((m) => MISSING[m] ?? m).join(", ")}</p> : null}
                      {x.isLive ? <p className="small" style={{ margin: "6px 0" }}><a href={x.path} target="_blank" rel="noopener">View on website ↗</a></p> : null}
                      <div className="btn-row" style={{ marginTop: 6 }}>
                        {x.status === "DRAFT" ? <button className="btn btn-secondary btn-sm" onClick={() => { setLocale(l); run(() => api(`/admin/products/${id}/translations/${l}/transition`, { body: { to: "IN_REVIEW" } }), "Submitted for review"); }}>Submit for review</button> : null}
                        {can("products.publish") && ["DRAFT", "IN_REVIEW"].includes(x.status) ? <button className="btn btn-success btn-sm" disabled={p.needsVerification} onClick={() => run(() => api(`/admin/products/${id}/translations/${l}/transition`, { body: { to: "PUBLISHED" } }), `${LANG[l]} published`)}>Publish</button> : null}
                        {can("products.publish") && ["PUBLISHED", "IN_REVIEW", "SCHEDULED"].includes(x.status) ? <button className="btn btn-secondary btn-sm" onClick={() => run(() => api(`/admin/products/${id}/translations/${l}/transition`, { body: { to: "DRAFT" } }), `${LANG[l]} back to draft`)}>{x.status === "PUBLISHED" ? "Unpublish" : "To draft"}</button> : null}
                      </div>
                    </>
                  ) : <p className="small muted">No translation.</p>}
                </div>
              );
            })}
            {tab !== "content" ? null : t ? <p className="small muted" style={{ marginTop: 8 }}>Last saved {fmtDate(t.updatedAt)}</p> : null}
          </section>
        </aside>
      </div>
    </>
  );
}
