"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Dialog, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { SortTh, sortRows, useSort } from "@/components/admin/sort";

interface CatTr { name: string; slug: string; seo: { title: string; description: string } } // slug and SEO are managed by the server
interface Cat { id?: string; isActive: boolean; productCount?: number; translations: Record<string, CatTr> }

export default function CategoriesPage() {
  const can = useCan();
  const toast = useToast();
  const [data, setData] = useState<{ locales: string[]; items: Cat[] } | null>(null);
  const [edit, setEdit] = useState<Cat | null>(null);
  const [error, setError] = useState("");
  const s = useSort();

  const load = () => api<{ locales: string[]; items: Cat[] }>("/admin/categories").then(setData);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, []);

  const blankTr = (): CatTr => ({ name: "", slug: "", seo: { title: "", description: "" } });
  const save = async () => {
    if (!edit) return;
    setError("");
    const translations = Object.fromEntries(Object.entries(edit.translations).filter(([, t]) => t.name));
    try {
      if (edit.id) await api(`/admin/categories/${edit.id}`, { method: "PUT", body: { ...edit, translations } });
      else await api("/admin/categories", { body: { ...edit, translations } });
      toast("Category saved");
      setEdit(null);
      load();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const nameOf = (c: Cat) => c.translations.nl?.name ?? Object.values(c.translations)[0]?.name ?? "?";

  return (
    <>
      <div className="page-header">
        <div><h1>Categories</h1></div>
        {can("categories.create") && data ? <button className="btn btn-primary" onClick={() => { setError(""); setEdit({ isActive: true, translations: Object.fromEntries(data.locales.map((l) => [l, blankTr()])) }); }}>New category</button> : null}
      </div>
      {error && !edit ? <Alert tone="danger">{error} <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setError(""); load().catch((e) => setError(errorText(e))); }}>Try again</button></Alert> : null}
      {!data ? (error ? null : <SkeletonRows />) : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><SortTh s={s} k="name">Category</SortTh><SortTh s={s} k="products">Products</SortTh><SortTh s={s} k="status">Status</SortTh><th /></tr></thead>
            <tbody>
              {sortRows(data.items, s.sort, { name: (c) => nameOf(c), products: (c) => c.productCount, status: (c) => c.isActive }).map((c) => (
                <tr key={c.id}>
                  <td><strong>{nameOf(c)}</strong><div className="muted small">{c.translations.en?.name}</div></td>
                  <td>{c.productCount}</td>
                  <td>{c.isActive ? <span className="badge badge-success">Active</span> : <span className="badge badge-neutral">Inactive</span>}</td>
                  <td className="btn-row">
                    {can("categories.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setEdit({ ...structuredClone(c), translations: Object.fromEntries(data.locales.map((l) => [l, c.translations[l] ?? blankTr()])) }); }}>Edit</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? "Edit category" : "New category"} wide footer={<>
        <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={save}>Save</button>
      </>}>
        {edit && data ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <SelectField label="Status" keepOrder value={edit.isActive ? "active" : "inactive"} onChange={(v) => setEdit({ ...edit, isActive: v === "active" })} options={[{ value: "active", label: "Active (shown on the website)" }, { value: "inactive", label: "Inactive (hidden on the website)" }]} />
            <div className="grid grid-2">
              {data.locales.map((l) => {
                const t = edit.translations[l] ?? blankTr();
                const set = (patch: Partial<CatTr>) => setEdit({ ...edit, translations: { ...edit.translations, [l]: { ...t, ...patch } } });
                return (
                  <fieldset key={l} className="repeater-item">
                    <legend style={{ fontWeight: 700 }}>{l === "nl" ? "Nederlands" : "English"}</legend>
                    <TextField label="Name" value={t.name} onChange={(name) => set({ name })} max={120} />
                  </fieldset>
                );
              })}
            </div>
          </>
        ) : null}
      </Dialog>
    </>
  );
}
