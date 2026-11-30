"use client";
import { useEffect, useState } from "react";
import { slugify } from "@fermeditech/shared";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";

interface CatTr { name: string; slug: string; description: string; seo: { title: string; description: string } }
interface Cat { id?: string; parentId: string | null; sortOrder: number; isVisible: boolean; productCount?: number; translations: Record<string, CatTr> }

export default function CategoriesPage() {
  const can = useCan();
  const toast = useToast();
  const [data, setData] = useState<{ locales: string[]; items: Cat[] } | null>(null);
  const [edit, setEdit] = useState<Cat | null>(null);
  const [error, setError] = useState("");

  const load = () => api<{ locales: string[]; items: Cat[] }>("/admin/categories").then(setData);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, []);

  const blankTr = (): CatTr => ({ name: "", slug: "", description: "", seo: { title: "", description: "" } });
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
  const remove = async (c: Cat) => {
    if (!confirm(`Delete "${c.translations.nl?.name}"?`)) return;
    try {
      await api(`/admin/categories/${c.id}`, { method: "DELETE" });
      load();
    } catch (e) {
      toast(errorText(e), true);
    }
  };
  const nameOf = (c: Cat) => c.translations.nl?.name ?? Object.values(c.translations)[0]?.name ?? "?";

  return (
    <>
      <div className="page-header">
        <div><h1>Categories</h1><p>Category names and addresses per language. Categories without published products are hidden on the website.</p></div>
        {can("categories.create") && data ? <button className="btn btn-primary" onClick={() => { setError(""); setEdit({ parentId: null, sortOrder: (data.items.length + 1) * 10, isVisible: true, translations: Object.fromEntries(data.locales.map((l) => [l, blankTr()])) }); }}>New category</button> : null}
      </div>
      {!data ? <SkeletonRows /> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Category</th>{data.locales.map((l) => <th key={l}>{l.toUpperCase()} address</th>)}<th>Products</th><th>Visible</th><th /></tr></thead>
            <tbody>
              {data.items.map((c) => (
                <tr key={c.id}>
                  <td><strong>{nameOf(c)}</strong>{c.parentId ? <div className="muted small">in {nameOf(data.items.find((x) => x.id === c.parentId)!)}</div> : null}<div className="muted small">{c.translations.en?.name}</div></td>
                  {data.locales.map((l) => <td key={l} className="mono small">{c.translations[l]?.slug ?? <span className="badge badge-missing">Missing</span>}</td>)}
                  <td>{c.productCount}</td>
                  <td>{c.isVisible ? "Yes" : "No"}</td>
                  <td className="btn-row">
                    {can("categories.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setEdit({ ...structuredClone(c), translations: Object.fromEntries(data.locales.map((l) => [l, c.translations[l] ?? blankTr()])) }); }}>Edit</button> : null}
                    {can("categories.delete") ? <button className="btn btn-danger btn-sm" onClick={() => remove(c)}>Delete</button> : null}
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
            <div className="grid grid-3">
              <SelectField label="Parent category" value={edit.parentId ?? ""} onChange={(v) => setEdit({ ...edit, parentId: v || null })} options={[{ value: "", label: "None (top level)" }, ...data.items.filter((c) => c.id !== edit.id).map((c) => ({ value: c.id!, label: nameOf(c) }))]} />
              <TextField label="Display order" type="number" value={String(edit.sortOrder)} onChange={(v) => setEdit({ ...edit, sortOrder: Number(v) })} />
              <div style={{ paddingTop: 28 }}><Checkbox label="Visible" checked={edit.isVisible} onChange={(isVisible) => setEdit({ ...edit, isVisible })} /></div>
            </div>
            <div className="grid grid-2">
              {data.locales.map((l) => {
                const t = edit.translations[l] ?? blankTr();
                const set = (patch: Partial<CatTr>) => setEdit({ ...edit, translations: { ...edit.translations, [l]: { ...t, ...patch } } });
                return (
                  <fieldset key={l} className="repeater-item">
                    <legend style={{ fontWeight: 700 }}>{l === "nl" ? "Nederlands" : "English"}</legend>
                    <TextField label="Name" value={t.name} onChange={(name) => set({ name, slug: t.slug && edit.id ? t.slug : slugify(name) })} max={120} />
                    <TextField label="Address (slug)" value={t.slug} onChange={(slug) => set({ slug })} hint={`/${l}/${l === "nl" ? "producten" : "products"}/c/${t.slug}`} />
                    <TextField label="Description" value={t.description} onChange={(description) => set({ description })} multiline rows={2} max={1000} />
                    <TextField label="SEO title" value={t.seo.title} onChange={(title) => set({ seo: { ...t.seo, title } })} max={70} />
                    <TextField label="Meta description" value={t.seo.description} onChange={(description) => set({ seo: { ...t.seo, description } })} max={170} />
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
