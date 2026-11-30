"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";

interface A { id?: string; key: string; dataType: string; unit: string | null; group: string; isFilterable: boolean; sortOrder: number; labels: Record<string, string>; usage?: number }
const GROUPS = ["general", "dimensions", "power", "oxygen", "battery", "compliance"];

export default function AttributesPage() {
  const can = useCan();
  const toast = useToast();
  const [items, setItems] = useState<A[] | null>(null);
  const [edit, setEdit] = useState<A | null>(null);
  const [error, setError] = useState("");
  const load = () => api<{ items: A[] }>("/admin/attributes").then((r) => setItems(r.items));
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, []);

  const save = async () => {
    if (!edit) return;
    setError("");
    try {
      const body = { key: edit.key, dataType: edit.dataType, unit: edit.unit || null, group: edit.group, isFilterable: edit.isFilterable, sortOrder: Number(edit.sortOrder), labels: edit.labels };
      if (edit.id) await api(`/admin/attributes/${edit.id}`, { method: "PUT", body });
      else await api("/admin/attributes", { body });
      toast("Specification saved");
      setEdit(null);
      load();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const remove = async (a: A) => {
    if (!confirm(`Delete "${a.labels.en ?? a.key}"?`)) return;
    try { await api(`/admin/attributes/${a.id}`, { method: "DELETE" }); load(); } catch (e) { toast(errorText(e), true); }
  };

  return (
    <>
      <div className="page-header">
        <div><h1>Specifications</h1><p>Specification types with translated labels. Values are entered per product and shown only when verified.</p></div>
        {can("attributes.create") ? <button className="btn btn-primary" onClick={() => { setError(""); setEdit({ key: "", dataType: "NUMBER", unit: "", group: "general", isFilterable: false, sortOrder: 0, labels: { nl: "", en: "" } }); }}>New specification</button> : null}
      </div>
      {error && !edit ? <Alert tone="danger">{error}</Alert> : null}
      {!items ? <SkeletonRows /> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Label (EN / NL)</th><th>Key</th><th>Type</th><th>Unit</th><th>Group</th><th>Used by</th><th /></tr></thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td><strong>{a.labels.en}</strong><div className="muted small">{a.labels.nl}</div></td>
                  <td className="mono small">{a.key}</td>
                  <td className="small">{a.dataType.toLowerCase()}</td>
                  <td className="small">{a.unit ?? "—"}</td>
                  <td className="small">{a.group}</td>
                  <td>{a.usage}</td>
                  <td className="btn-row">
                    {can("attributes.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setEdit(structuredClone(a)); }}>Edit</button> : null}
                    {can("attributes.delete") ? <button className="btn btn-danger btn-sm" disabled={Boolean(a.usage)} onClick={() => remove(a)}>Delete</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? "Edit specification" : "New specification"} footer={<>
        <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={save}>Save</button>
      </>}>
        {edit ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="grid grid-2">
              <TextField label="Label (EN)" value={edit.labels.en ?? ""} onChange={(en) => setEdit({ ...edit, labels: { ...edit.labels, en } })} max={80} />
              <TextField label="Label (NL)" value={edit.labels.nl ?? ""} onChange={(nl) => setEdit({ ...edit, labels: { ...edit.labels, nl } })} max={80} />
              <TextField label="Key" value={edit.key} onChange={(key) => setEdit({ ...edit, key: key.toLowerCase() })} hint="e.g. weight, battery_capacity" />
              <SelectField label="Type" value={edit.dataType} onChange={(dataType) => setEdit({ ...edit, dataType })} options={[{ value: "NUMBER", label: "Number" }, { value: "TEXT", label: "Text" }, { value: "BOOLEAN", label: "Yes / no" }]} />
              <TextField label="Unit" value={edit.unit ?? ""} onChange={(unit) => setEdit({ ...edit, unit })} hint="kg, Wh, L/min, dB(A)…" />
              <SelectField label="Group" value={edit.group} onChange={(group) => setEdit({ ...edit, group })} options={GROUPS.map((g) => ({ value: g, label: g }))} />
              <TextField label="Display order" type="number" value={String(edit.sortOrder)} onChange={(v) => setEdit({ ...edit, sortOrder: Number(v) })} />
            </div>
            <Checkbox label="Usable as a catalogue filter" checked={edit.isFilterable} onChange={(isFilterable) => setEdit({ ...edit, isFilterable })} />
          </>
        ) : null}
      </Dialog>
    </>
  );
}
