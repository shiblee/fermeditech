"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Dialog, SkeletonRows, TextField, useToast } from "@/components/admin/ui";

interface M { id?: string; name: string; website: string; description: Record<string, string>; productCount?: number }

export default function ManufacturersPage() {
  const can = useCan();
  const toast = useToast();
  const [items, setItems] = useState<M[] | null>(null);
  const [edit, setEdit] = useState<M | null>(null);
  const [error, setError] = useState("");
  const load = () => api<{ items: M[] }>("/admin/manufacturers").then((r) => setItems(r.items));
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, []);

  const save = async () => {
    if (!edit) return;
    setError("");
    try {
      const body = { name: edit.name, website: edit.website, description: edit.description };
      if (edit.id) await api(`/admin/manufacturers/${edit.id}`, { method: "PUT", body });
      else await api("/admin/manufacturers", { body });
      toast("Manufacturer saved");
      setEdit(null);
      load();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const remove = async (m: M) => {
    if (!confirm(`Delete ${m.name}?`)) return;
    try { await api(`/admin/manufacturers/${m.id}`, { method: "DELETE" }); load(); } catch (e) { toast(errorText(e), true); }
  };

  return (
    <>
      <div className="page-header">
        <div><h1>Manufacturers</h1><p>Brands of the equipment in the catalogue and the supported-equipment list.</p></div>
        {can("manufacturers.create") ? <button className="btn btn-primary" onClick={() => { setError(""); setEdit({ name: "", website: "", description: {} }); }}>New manufacturer</button> : null}
      </div>
      {!items ? <SkeletonRows /> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Name</th><th>Website</th><th>Products</th><th /></tr></thead>
            <tbody>
              {items.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.name}</strong></td>
                  <td className="small">{m.website ? <a href={m.website} target="_blank" rel="noopener noreferrer">{m.website}</a> : "—"}</td>
                  <td>{m.productCount}</td>
                  <td className="btn-row">
                    {can("manufacturers.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setEdit(structuredClone(m)); }}>Edit</button> : null}
                    {can("manufacturers.delete") ? <button className="btn btn-danger btn-sm" disabled={Boolean(m.productCount)} title={m.productCount ? "In use by products" : undefined} onClick={() => remove(m)}>Delete</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? "Edit manufacturer" : "New manufacturer"} footer={<>
        <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={!edit?.name} onClick={save}>Save</button>
      </>}>
        {edit ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <TextField label="Name" value={edit.name} onChange={(name) => setEdit({ ...edit, name })} max={120} required />
            <TextField label="Website" value={edit.website} onChange={(website) => setEdit({ ...edit, website })} hint="https://…" />
            <TextField label="Description (NL)" value={edit.description.nl ?? ""} onChange={(nl) => setEdit({ ...edit, description: { ...edit.description, nl } })} multiline rows={2} max={1000} />
            <TextField label="Description (EN)" value={edit.description.en ?? ""} onChange={(en) => setEdit({ ...edit, description: { ...edit.description, en } })} multiline rows={2} max={1000} />
          </>
        ) : null}
      </Dialog>
    </>
  );
}
