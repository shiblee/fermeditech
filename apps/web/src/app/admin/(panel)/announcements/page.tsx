"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, Empty, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";

interface Ann {
  id?: string;
  severity: "INFO" | "WARNING" | "URGENT";
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  translations: Record<string, { text: string; linkLabel: string; linkUrl: string }>;
}
const LOCALES = ["nl", "en"];
const empty = (): Ann => ({ severity: "INFO", isActive: true, startsAt: null, endsAt: null, translations: Object.fromEntries(LOCALES.map((l) => [l, { text: "", linkLabel: "", linkUrl: "" }])) });
const toInput = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 16) : "");

export default function AnnouncementsPage() {
  const can = useCan();
  const toast = useToast();
  const [items, setItems] = useState<Ann[] | null>(null);
  const [edit, setEdit] = useState<Ann | null>(null);
  const [error, setError] = useState("");

  const load = () => api<{ items: Ann[] }>("/admin/announcements").then((r) => setItems(r.items));
  useEffect(() => {
    load().catch((e) => setError(errorText(e)));
  }, []);

  const save = async () => {
    if (!edit) return;
    setError("");
    try {
      const body = { ...edit, id: undefined };
      if (edit.id) await api(`/admin/announcements/${edit.id}`, { method: "PUT", body });
      else await api("/admin/announcements", { body });
      toast("Announcement saved");
      setEdit(null);
      load();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const remove = async (id: string) => {
    if (!confirm("Delete this announcement?")) return;
    try {
      await api(`/admin/announcements/${id}`, { method: "DELETE" });
      load();
    } catch (e) {
      toast(errorText(e), true);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Announcements</h1>
          <p>Banner messages under the header, e.g. holiday opening hours or service notices. Shown only in languages with text.</p>
        </div>
        {can("announcements.create") ? <button className="btn btn-primary" onClick={() => setEdit(empty())}>New announcement</button> : null}
      </div>
      {!items ? <SkeletonRows /> : items.length === 0 ? <div className="card"><Empty icon="alert" title="No announcements">Create one to show a notice on every page.</Empty></div> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th scope="col">Message (NL)</th><th scope="col">Type</th><th scope="col">Period</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <td>{a.translations.nl?.text || <span className="muted">—</span>}<div className="muted small">{a.translations.en?.text}</div></td>
                  <td><span className={`badge badge-${a.severity === "URGENT" ? "danger" : a.severity === "WARNING" ? "warning" : "info"}`}>{a.severity.toLowerCase()}</span></td>
                  <td className="small">{a.startsAt ? fmtDate(a.startsAt) : "Now"} → {a.endsAt ? fmtDate(a.endsAt) : "no end"}</td>
                  <td>{a.isActive ? <span className="badge badge-success">Active</span> : <span className="badge badge-neutral">Off</span>}</td>
                  <td className="btn-row">
                    {can("announcements.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => setEdit(structuredClone(a))}>Edit</button> : null}
                    {can("announcements.delete") ? <button className="btn btn-danger btn-sm" onClick={() => remove(a.id!)}>Delete</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? "Edit announcement" : "New announcement"} wide footer={<>
        <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn btn-primary" onClick={save}>Save</button>
      </>}>
        {edit ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="grid grid-3">
              <SelectField label="Type" value={edit.severity} onChange={(v) => setEdit({ ...edit, severity: v as Ann["severity"] })} options={[{ value: "INFO", label: "Information" }, { value: "WARNING", label: "Warning" }, { value: "URGENT", label: "Urgent" }]} />
              <div className="field"><label htmlFor="as">Show from</label><input id="as" type="datetime-local" value={toInput(edit.startsAt)} onChange={(e) => setEdit({ ...edit, startsAt: e.target.value ? new Date(e.target.value).toISOString() : null })} /></div>
              <div className="field"><label htmlFor="ae">Show until</label><input id="ae" type="datetime-local" value={toInput(edit.endsAt)} onChange={(e) => setEdit({ ...edit, endsAt: e.target.value ? new Date(e.target.value).toISOString() : null })} /></div>
            </div>
            <Checkbox label="Active" checked={edit.isActive} onChange={(isActive) => setEdit({ ...edit, isActive })} />
            <div className="grid grid-2" style={{ marginTop: 16 }}>
              {LOCALES.map((l) => (
                <fieldset key={l} className="repeater-item">
                  <legend style={{ fontWeight: 700 }}>{l === "nl" ? "Nederlands" : "English"}</legend>
                  <TextField label="Message" value={edit.translations[l]?.text ?? ""} max={300} multiline rows={2} onChange={(text) => setEdit({ ...edit, translations: { ...edit.translations, [l]: { ...edit.translations[l]!, text } } })} />
                  <TextField label="Link text (optional)" value={edit.translations[l]?.linkLabel ?? ""} max={40} onChange={(linkLabel) => setEdit({ ...edit, translations: { ...edit.translations, [l]: { ...edit.translations[l]!, linkLabel } } })} />
                  <TextField label="Link (optional)" value={edit.translations[l]?.linkUrl ?? ""} hint="/nl/… , https://…, tel: or mailto:" onChange={(linkUrl) => setEdit({ ...edit, translations: { ...edit.translations, [l]: { ...edit.translations[l]!, linkUrl } } })} />
                </fieldset>
              ))}
            </div>
          </>
        ) : null}
      </Dialog>
    </>
  );
}
