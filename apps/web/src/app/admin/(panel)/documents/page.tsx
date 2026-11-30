"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { MediaBrowser } from "@/components/admin/MediaPicker";
import { DOC_TYPE_LABEL } from "@/components/admin/catalogue-constants";
import { Alert, Dialog, Empty, fmtDate, Pagination, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";

interface Doc {
  id: string; type: string; visibility: string; locale: string | null; title: Record<string, string>; status: string; expiresAt: string | null;
  file: { url: string; sizeBytes: number; version: number } | null; versions: { version: number; isCurrent: boolean; createdAt: string; notes: string | null; originalName: string }[]; products: string[];
}
type Form = { id?: string; type: string; visibility: string; locale: string; titleNl: string; titleEn: string; status: string; expiresAt: string; mediaId: string; mediaName: string; notes: string };

export default function DocumentsPage() {
  const can = useCan();
  const toast = useToast();
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Doc[]; total: number; pageCount: number } | null>(null);
  const [edit, setEdit] = useState<Form | null>(null);
  const [versionFor, setVersionFor] = useState<Doc | null>(null);
  const [history, setHistory] = useState<Doc | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page), ...(type ? { type } : {}), ...(q ? { q } : {}) });
    api(`/admin/documents?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [page, type, q]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);

  const save = async () => {
    if (!edit) return;
    setError("");
    const body = { type: edit.type, visibility: edit.visibility, locale: edit.locale || null, title: { nl: edit.titleNl, en: edit.titleEn }, status: edit.status, expiresAt: edit.expiresAt ? new Date(edit.expiresAt).toISOString() : null };
    try {
      if (edit.id) await api(`/admin/documents/${edit.id}`, { method: "PUT", body });
      else await api("/admin/documents", { body: { ...body, mediaId: edit.mediaId } });
      toast("Document saved");
      setEdit(null);
      load();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const uploadVersion = async () => {
    if (!versionFor || !edit?.mediaId) return;
    try {
      await api(`/admin/documents/${versionFor.id}/versions`, { body: { mediaId: edit.mediaId, notes: edit.notes } });
      toast("New version saved");
      setVersionFor(null);
      setEdit(null);
      load();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const remove = async (d: Doc) => {
    if (!confirm(`Delete "${d.title.nl || d.title.en}" and all its versions?`)) return;
    try { await api(`/admin/documents/${d.id}`, { method: "DELETE" }); load(); } catch (e) { toast(errorText(e), true); }
  };
  const blank = (): Form => ({ type: "MANUAL", visibility: "PUBLIC", locale: "", titleNl: "", titleEn: "", status: "PUBLISHED", expiresAt: "", mediaId: "", mediaName: "", notes: "" });
  const expired = (d: Doc) => d.expiresAt && new Date(d.expiresAt) < new Date();

  return (
    <>
      <div className="page-header">
        <div><h1>Document library</h1><p>Manuals, datasheets, certificates and brochures, with version history. Only the current version is served.</p></div>
        {can("documents.create") ? <button className="btn btn-primary" onClick={() => { setError(""); setEdit(blank()); }}>New document</button> : null}
      </div>
      <div className="toolbar">
        <input type="search" aria-label="Search documents" placeholder="Search title…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select aria-label="Type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}><option value="">All types</option>{Object.entries(DOC_TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="book" title="No documents" /></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Document</th><th>Type</th><th>Language</th><th>Products</th><th>Version</th><th>Status</th><th /></tr></thead>
              <tbody>
                {data.items.map((d) => (
                  <tr key={d.id}>
                    <td>{d.file ? <a href={d.file.url} target="_blank" rel="noopener">{d.title.nl || d.title.en}</a> : d.title.nl}<div className="muted small">{d.visibility === "PRIVATE" ? "Private · " : ""}{d.file ? `${Math.round(d.file.sizeBytes / 1024)} KB` : ""}</div></td>
                    <td className="small">{DOC_TYPE_LABEL[d.type]}</td>
                    <td className="small">{d.locale?.toUpperCase() ?? "—"}</td>
                    <td className="small">{d.products.join(", ") || "—"}</td>
                    <td className="small"><button className="btn btn-ghost btn-sm" onClick={() => setHistory(d)}>v{d.file?.version ?? 1} ({d.versions.length})</button></td>
                    <td>{expired(d) ? <span className="badge badge-danger">Expired</span> : <span className={`badge badge-${d.status}`}>{d.status.toLowerCase()}</span>}{d.expiresAt ? <div className="muted small">until {fmtDate(d.expiresAt).slice(0, 11)}</div> : null}</td>
                    <td className="btn-row">
                      {can("documents.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setEdit({ ...blank(), id: d.id, type: d.type, visibility: d.visibility, locale: d.locale ?? "", titleNl: d.title.nl ?? "", titleEn: d.title.en ?? "", status: d.status, expiresAt: d.expiresAt ? d.expiresAt.slice(0, 10) : "" }); }}>Edit</button> : null}
                      {can("documents.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setVersionFor(d); setEdit(blank()); }}>New version</button> : null}
                      {can("documents.delete") ? <button className="btn btn-danger btn-sm" disabled={d.products.length > 0} title={d.products.length ? "Attached to products" : undefined} onClick={() => remove(d)}>Delete</button> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}

      <Dialog open={Boolean(edit) && !versionFor} onClose={() => setEdit(null)} title={edit?.id ? "Edit document" : "New document"} wide footer={<>
        <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={!edit || (!edit.id && !edit.mediaId) || (!edit.titleNl && !edit.titleEn)} onClick={save}>Save</button>
      </>}>
        {edit ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="grid grid-3">
              <SelectField label="Type" value={edit.type} onChange={(v) => setEdit({ ...edit, type: v })} options={Object.entries(DOC_TYPE_LABEL).map(([value, label]) => ({ value, label }))} />
              <SelectField label="Language" value={edit.locale} onChange={(v) => setEdit({ ...edit, locale: v })} options={[{ value: "", label: "Not specified" }, { value: "nl", label: "Dutch" }, { value: "en", label: "English" }]} />
              <SelectField label="Status" value={edit.status} onChange={(v) => setEdit({ ...edit, status: v })} options={[{ value: "PUBLISHED", label: "Published" }, { value: "DRAFT", label: "Draft" }, { value: "ARCHIVED", label: "Archived" }]} />
              <TextField label="Title (NL)" value={edit.titleNl} onChange={(v) => setEdit({ ...edit, titleNl: v })} max={200} />
              <TextField label="Title (EN)" value={edit.titleEn} onChange={(v) => setEdit({ ...edit, titleEn: v })} max={200} />
              <div className="field"><label htmlFor="exp">Expires on (certificates)</label><input id="exp" type="date" value={edit.expiresAt} onChange={(e) => setEdit({ ...edit, expiresAt: e.target.value })} /></div>
            </div>
            {!edit.id ? (
              <>
                <SelectField label="Visibility" value={edit.visibility} onChange={(v) => setEdit({ ...edit, visibility: v, mediaId: "", mediaName: "" })} options={[{ value: "PUBLIC", label: "Public (website)" }, { value: "PRIVATE", label: "Private (signed links only)" }]} />
                <p className="small"><strong>File:</strong> {edit.mediaName || "choose or upload a PDF below"}{edit.visibility === "PRIVATE" ? " (private files are uploaded with private visibility)" : ""}</p>
                {edit.visibility === "PUBLIC" ? <MediaBrowser type="pdf" selectedId={edit.mediaId} onSelect={(m) => setEdit((f) => f && { ...f, mediaId: m.id, mediaName: m.originalName })} /> : <PrivateUpload onUploaded={(id, name) => setEdit((f) => f && { ...f, mediaId: id, mediaName: name })} />}
              </>
            ) : null}
          </>
        ) : null}
      </Dialog>

      <Dialog open={Boolean(versionFor)} onClose={() => { setVersionFor(null); setEdit(null); }} title={`New version: ${versionFor?.title.nl || versionFor?.title.en || ""}`} wide footer={<>
        <button className="btn btn-secondary" onClick={() => { setVersionFor(null); setEdit(null); }}>Cancel</button>
        <button className="btn btn-primary" disabled={!edit?.mediaId} onClick={uploadVersion}>Save version</button>
      </>}>
        {edit && versionFor ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <TextField label="What changed? (optional)" value={edit.notes} onChange={(notes) => setEdit({ ...edit, notes })} max={300} />
            <p className="small"><strong>File:</strong> {edit.mediaName || "choose or upload below"}</p>
            {versionFor.visibility === "PUBLIC" ? <MediaBrowser type="pdf" selectedId={edit.mediaId} onSelect={(m) => setEdit((f) => f && { ...f, mediaId: m.id, mediaName: m.originalName })} /> : <PrivateUpload onUploaded={(id, name) => setEdit((f) => f && { ...f, mediaId: id, mediaName: name })} />}
          </>
        ) : null}
      </Dialog>

      <Dialog open={Boolean(history)} onClose={() => setHistory(null)} title="Version history">
        {history ? (
          <ol style={{ paddingLeft: 20 }}>
            {history.versions.map((v) => (
              <li key={v.version} style={{ marginBottom: 8 }}>
                <strong>v{v.version}</strong>{v.isCurrent ? " (current)" : ""} · {fmtDate(v.createdAt)} · <span className="mono small">{v.originalName}</span>
                {v.notes ? <div className="muted small">{v.notes}</div> : null}
              </li>
            ))}
          </ol>
        ) : null}
      </Dialog>
    </>
  );
}

function PrivateUpload({ onUploaded }: { onUploaded: (id: string, name: string) => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <label className="btn btn-secondary" style={{ cursor: "pointer" }}>
      {busy ? "Uploading…" : "Upload private file"}
      <input type="file" accept="application/pdf,image/*" className="visually-hidden" disabled={busy} onChange={async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const form = new FormData();
        form.append("file", file);
        form.append("visibility", "PRIVATE");
        setBusy(true);
        try {
          const m = await api<{ id: string; originalName: string }>("/admin/media", { form });
          onUploaded(m.id, m.originalName);
        } catch (err) {
          toast(errorText(err), true);
        } finally {
          setBusy(false);
        }
      }} />
    </label>
  );
}
