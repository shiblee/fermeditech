"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";

interface A { id?: string; dataType: string; unit: string | null; group: string; isFilterable: boolean; labels: Record<string, string>; usage?: number } // the key is managed by the server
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
      const body = { dataType: edit.dataType, unit: edit.unit || null, group: edit.group, isFilterable: edit.isFilterable, labels: edit.labels };
      if (edit.id) await api(`/admin/attributes/${edit.id}`, { method: "PUT", body });
      else await api("/admin/attributes", { body });
      toast("Specification saved");
      setEdit(null);
      load();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <>
      <div className="page-header">
        <div><h1>Specifications</h1></div>
        {can("attributes.create") ? <button className="btn btn-primary" onClick={() => { setError(""); setEdit({ dataType: "NUMBER", unit: "", group: "general", isFilterable: false, labels: { nl: "", en: "" } }); }}>New specification</button> : null}
      </div>
      {error && !edit ? <Alert tone="danger">{error}</Alert> : null}
      {!items ? (error ? null : <SkeletonRows />) : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Label (EN / NL)</th><th>Type</th><th>Unit</th><th>Group</th><th>Used by</th><th /></tr></thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td><strong>{a.labels.en}</strong><div className="muted small">{a.labels.nl}</div></td>
                  <td className="small">{a.dataType.toLowerCase()}</td>
                  <td className="small">{a.unit ?? "—"}</td>
                  <td className="small">{a.group}</td>
                  <td>{a.usage}</td>
                  <td className="btn-row">
                    {can("attributes.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setEdit(structuredClone(a)); }}>Edit</button> : null}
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
              <SelectField label="Type" value={edit.dataType} onChange={(dataType) => setEdit({ ...edit, dataType })} options={[{ value: "NUMBER", label: "Number" }, { value: "TEXT", label: "Text" }, { value: "BOOLEAN", label: "Yes / no" }]} />
              <TextField label="Unit" value={edit.unit ?? ""} onChange={(unit) => setEdit({ ...edit, unit })} hint="kg, Wh, L/min, dB(A)…" />
              <SelectField label="Group" value={edit.group} onChange={(group) => setEdit({ ...edit, group })} options={GROUPS.map((g) => ({ value: g, label: g }))} />
            </div>
            <Checkbox label="Usable as a catalogue filter" checked={edit.isFilterable} onChange={(isFilterable) => setEdit({ ...edit, isFilterable })} />
          </>
        ) : null}
      </Dialog>
    </>
  );
}
