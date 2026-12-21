"use client";
// Companies: the organisations customers belong to (name and logo). A customer is linked to a company on the
// customer's own page or in the New customer form. No delete, like the other admin sections.
import { useEffect, useRef, useState } from "react";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { Alert, Dialog, Empty, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { SortTh, sortRows, useSort } from "@/components/admin/sort";
import type { Company } from "@/components/admin/CustomerPortalAdmin";

interface Edit { id?: string; name: string; logoId: string | null; preview?: string }

const LOGO_BOX = { display: "grid", placeItems: "center", background: "#fff", border: "1px solid var(--color-border)", borderRadius: 8 } as const;

export default function CompaniesPage() {
  const toast = useToast();
  const [items, setItems] = useState<Company[] | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const s = useSort();
  const fileInput = useRef<HTMLInputElement>(null);

  const load = () => api<{ items: Company[] }>("/admin/companies").then((r) => setItems(r.items));
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, []);

  const open = (c?: Company) => {
    setError(""); setFieldErrors({});
    setEdit(c ? { id: c.id, name: c.name, logoId: c.logoId, preview: c.logo?.small } : { name: "", logoId: null });
  };
  const save = async () => {
    if (!edit) return;
    if (edit.name.trim().length < 2) return setFieldErrors({ name: "Enter the company name (at least 2 characters)." });
    setError(""); setFieldErrors({}); setSaving(true);
    const body = { name: edit.name.trim(), logoId: edit.logoId };
    try {
      if (edit.id) await api(`/admin/companies/${edit.id}`, { method: "PUT", body });
      else await api("/admin/companies", { body });
      toast("Company saved");
      setEdit(null);
      load();
    } catch (e) {
      const details = e instanceof ApiError ? (e.details as { path: string; message: string }[] | undefined) : undefined;
      if (details?.length) setFieldErrors(Object.fromEntries(details.map((d) => [d.path, d.message])));
      else setError(errorText(e));
    } finally { setSaving(false); }
  };
  const upload = async (file: File) => {
    setUploading(true); setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const m = await api<{ id: string; url: string; variants?: Record<string, string> }>("/admin/media", { form });
      setEdit((e) => e && { ...e, logoId: m.id, preview: m.variants?.["480"] ?? m.url });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Companies</h1>
        </div>
        <button className="btn btn-primary" onClick={() => open()}>New company</button>
      </div>
      {error && !edit ? <Alert tone="danger">{error}</Alert> : null}

      {!items ? (error ? null : <SkeletonRows />) : items.length === 0 ? (
        <div className="card"><Empty icon="building" title="No companies yet">Add a company, then choose it for its customers.</Empty></div>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><SortTh s={s} k="logo">Logo</SortTh><SortTh s={s} k="name">Company name</SortTh><SortTh s={s} k="customers">Customers</SortTh><th><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              {sortRows(items, s.sort, { logo: (c) => (c.logo ? 1 : 0), name: (c) => c.name, customers: (c) => c.customers }).map((c) => (
                <tr key={c.id}>
                  <td><span style={{ ...LOGO_BOX, width: 120, height: 48 }}>{c.logo ? <img src={c.logo.small} alt="" style={{ maxWidth: 104, maxHeight: 38 }} /> : <span className="muted small">—</span>}</span></td>
                  <td><strong>{c.name}</strong></td>
                  <td>{c.customers ? <a href={`/admin/customers?company=${c.id}`} title={`Show the customers of ${c.name}`}>{c.customers}</a> : 0}</td>
                  <td className="btn-row"><button className="btn btn-secondary btn-sm" onClick={() => open(c)}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? `Edit ${edit.name}` : "New company"} footer={<>
        <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={!edit?.name.trim() || uploading || saving} onClick={save}>{saving ? "Saving…" : "Save"}</button>
      </>}>
        {edit ? (
          <form onSubmit={(e) => { e.preventDefault(); save(); }} noValidate>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <TextField label="Company name" value={edit.name} onChange={(name) => { setEdit({ ...edit, name }); setFieldErrors({}); }} max={200} required error={fieldErrors.name} />
            <div className="field">
              <span style={{ fontWeight: 600 }}>Logo</span>
              <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", marginTop: 6 }}>
                <span style={{ ...LOGO_BOX, width: 180, height: 72 }}>
                  {edit.preview ? <img src={edit.preview} alt="" style={{ maxWidth: 160, maxHeight: 56 }} /> : <span className="muted small">No logo yet</span>}
                </span>
                <div>
                  <label className="btn btn-secondary btn-sm" style={{ cursor: uploading ? "wait" : "pointer" }}>
                    {uploading ? "Uploading…" : edit.logoId ? "Replace logo" : "Upload logo"}
                    <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif" className="visually-hidden" disabled={uploading} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
                  </label>
                  {edit.logoId ? <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 8 }} onClick={() => setEdit({ ...edit, logoId: null, preview: undefined })}>Remove logo</button> : null}
                </div>
              </div>
              {fieldErrors.logoId ? <span className="error">{fieldErrors.logoId}</span> : <span className="hint">Optional. Shown to the company's customers in the customer portal.</span>}
            </div>
            <button type="submit" hidden />
          </form>
        ) : null}
      </Dialog>
    </>
  );
}
