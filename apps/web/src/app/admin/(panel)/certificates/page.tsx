"use client";
// Certificates shown on the website's Certificates page. Stored as documents of type CERTIFICATE (public PDFs);
// a certificate is shown while it is Published and not past its "valid until" date.
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { FileUpload } from "@/components/admin/FileUpload";
import { Alert, Dialog, Empty, Pagination, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { SortTh, useSort } from "@/components/admin/sort";

interface Cert {
  id: string; title: Record<string, string>; status: string; expiresAt: string | null;
  file: { url: string; sizeBytes: number; version: number } | null; versions: { version: number }[];
}
type Form = { id?: string; titleNl: string; titleEn: string; status: string; expiresAt: string; mediaId: string; mediaName: string };

const STATUS_LABEL: Record<string, string> = { PUBLISHED: "Published", DRAFT: "Draft", ARCHIVED: "Archived" };
const STATUS_TONE: Record<string, string> = { PUBLISHED: "success", DRAFT: "neutral", ARCHIVED: "neutral" };
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const blank = (): Form => ({ titleNl: "", titleEn: "", status: "PUBLISHED", expiresAt: "", mediaId: "", mediaName: "" });

export default function CertificatesPage() {
  const can = useCan();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const s = useSort(null, () => setPage(1));
  const [data, setData] = useState<{ items: Cert[]; total: number; pageCount: number } | null>(null);
  const [edit, setEdit] = useState<Form | null>(null);
  const [versionFor, setVersionFor] = useState<Cert | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page), type: "CERTIFICATE", ...(q ? { q } : {}) });
    if (s.param) qs.set("sort", s.param);
    api(`/admin/documents?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [page, q, s.param]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);

  const close = () => { setEdit(null); setVersionFor(null); setError(""); };
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setSaving(true); setError("");
    try { await fn(); toast(done); close(); load(); } catch (e) { setError(errorText(e)); } finally { setSaving(false); }
  };
  const save = () => {
    if (!edit) return;
    const body = { type: "CERTIFICATE", visibility: "PUBLIC", locale: null, title: { nl: edit.titleNl.trim(), en: edit.titleEn.trim() }, status: edit.status, expiresAt: edit.expiresAt ? new Date(`${edit.expiresAt}T23:59:59Z`).toISOString() : null };
    return run(() => edit.id ? api(`/admin/documents/${edit.id}`, { method: "PUT", body }) : api("/admin/documents", { body: { ...body, mediaId: edit.mediaId } }), "Certificate saved");
  };
  const saveVersion = () => versionFor && edit ? run(() => api(`/admin/documents/${versionFor.id}/versions`, { body: { mediaId: edit.mediaId, notes: "" } }), "New file saved") : undefined;
  const expired = (c: Cert) => Boolean(c.expiresAt && new Date(c.expiresAt) < new Date());

  return (
    <>
      <div className="page-header">
        <div><h1>Certificates</h1></div>
        {can("documents.create") ? <button className="btn btn-primary" onClick={() => { setError(""); setEdit(blank()); }}>New certificate</button> : null}
      </div>
      {error && !edit ? <Alert tone="danger">{error}</Alert> : null}
      <div className="inquiry-toolbar toolbar-search-first">
        <input type="search" aria-label="Search certificates" placeholder="Search title…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="award" title="No certificates">{q ? "No certificates match this search." : "Add a certificate to show it on the website's Certificates page."}</Empty></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><SortTh s={s} k="titleEn">Certificate</SortTh><SortTh s={s} k="expires">Valid until</SortTh><SortTh s={s} k="status">Status</SortTh><th><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {data.items.map((c) => (
                  <tr key={c.id}>
                    <td>
                      {c.file ? <a href={c.file.url} target="_blank" rel="noopener" style={{ fontWeight: 600 }}>{c.title.en || c.title.nl}</a> : c.title.en || c.title.nl}
                      <div className="muted small">{c.title.nl && c.title.en && c.title.nl !== c.title.en ? `NL: ${c.title.nl} · ` : ""}{c.file ? `PDF · ${Math.max(1, Math.round(c.file.sizeBytes / 1024))} KB` : "No file"}</div>
                    </td>
                    <td className="small">{c.expiresAt ? day(c.expiresAt) : "No end date"}</td>
                    <td>{expired(c) ? <span className="badge badge-danger">Expired</span> : <span className={`badge badge-${STATUS_TONE[c.status] ?? "neutral"}`}>{STATUS_LABEL[c.status] ?? c.status}</span>}</td>
                    <td className="btn-row">
                      {can("documents.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setEdit({ ...blank(), id: c.id, titleNl: c.title.nl ?? "", titleEn: c.title.en ?? "", status: c.status, expiresAt: c.expiresAt ? c.expiresAt.slice(0, 10) : "" }); }}>Edit</button> : null}
                      {can("documents.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setVersionFor(c); setEdit(blank()); }}>Replace file</button> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}

      <Dialog open={Boolean(edit) && !versionFor} onClose={close} title={edit?.id ? "Edit certificate" : "New certificate"} wide footer={<>
        <button className="btn btn-secondary" onClick={close}>Cancel</button>
        <button className="btn btn-primary" disabled={saving || !edit || (!edit.id && !edit.mediaId) || (!edit.titleNl.trim() && !edit.titleEn.trim())} onClick={() => void save()}>{saving ? "Saving…" : "Save"}</button>
      </>}>
        {edit ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="grid grid-2">
              <TextField label="Title (English)" value={edit.titleEn} onChange={(v) => setEdit({ ...edit, titleEn: v })} max={200} />
              <TextField label="Title (Dutch)" value={edit.titleNl} onChange={(v) => setEdit({ ...edit, titleNl: v })} max={200} />
              <div className="field"><label htmlFor="cert-exp">Valid until (optional)</label><input id="cert-exp" type="date" value={edit.expiresAt} onChange={(e) => setEdit({ ...edit, expiresAt: e.target.value })} /></div>
              <SelectField label="Status" value={edit.status} onChange={(v) => setEdit({ ...edit, status: v })} options={[{ value: "PUBLISHED", label: "Published (shown on the website)" }, { value: "DRAFT", label: "Draft (hidden)" }, { value: "ARCHIVED", label: "Archived (hidden)" }]} />
            </div>
            {!edit.id ? <FileUpload fileName={edit.mediaName} onUploaded={(id, name) => setEdit((f) => f && { ...f, mediaId: id, mediaName: name })} /> : null}
            <p className="muted small" style={{ marginBottom: 0 }}>Published certificates are shown on the website&apos;s Certificates page until the &quot;valid until&quot; date.</p>
          </>
        ) : null}
      </Dialog>

      <Dialog open={Boolean(versionFor)} onClose={close} title={`Replace file: ${versionFor?.title.en || versionFor?.title.nl || ""}`} footer={<>
        <button className="btn btn-secondary" onClick={close}>Cancel</button>
        <button className="btn btn-primary" disabled={saving || !edit?.mediaId} onClick={() => void saveVersion()}>{saving ? "Saving…" : "Save"}</button>
      </>}>
        {edit && versionFor ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <FileUpload fileName={edit.mediaName} onUploaded={(id, name) => setEdit((f) => f && { ...f, mediaId: id, mediaName: name })} />
          </>
        ) : null}
      </Dialog>
    </>
  );
}
