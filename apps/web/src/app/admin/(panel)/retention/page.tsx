"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, SkeletonRows, TextField, useConfirm, useToast } from "@/components/admin/ui";
import { SortTh, sortRows, useSort } from "@/components/admin/sort";

interface P { entity: string; label: string; description: string; legalBasis: string; action: string; retainDays: number; defaultDays: number; minDays: number; isActive: boolean; lastRunAt: string | null; lastResult: { count: number } | null; dueNow: number }
const period = (d: number) => (d % 365 === 0 ? `${d / 365} year${d === 365 ? "" : "s"}` : d % 30 === 0 && d >= 60 ? `${d / 30} months` : `${d} days`);

export default function Retention() {
  const can = useCan();
  const toast = useToast();
  const askConfirm = useConfirm();
  const [items, setItems] = useState<P[] | null>(null);
  const [error, setError] = useState("");
  const s = useSort();
  const [edit, setEdit] = useState<P | null>(null);
  const [days, setDays] = useState("");
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState("");
  const load = useCallback(() => api<{ items: P[] }>("/admin/retention").then((r) => setItems(r.items)).catch((e) => setError(errorText(e))), []);
  useEffect(() => { void load(); }, [load]);

  const run = async (entity?: string) => {
    const p = items?.find((i) => i.entity === entity);
    if (!(await askConfirm({ title: entity ? `Apply "${p?.label}" now?` : "Apply all active policies now?", message: <p>{entity ? `${p?.dueNow} record(s) will be ${p?.action === "DELETE" ? "deleted" : "anonymised"}.` : "Records that are due are deleted or anonymised."} <strong>This cannot be undone.</strong></p>, confirmLabel: "Apply now", tone: "danger" }))) return;
    setBusy(entity ?? "all");
    try { await api("/admin/retention/run", { body: entity ? { entity } : {} }); toast("Retention applied"); await load(); } catch (e) { toast(errorText(e), true); } finally { setBusy(""); }
  };

  return (
    <>
      <div className="page-header">
        <div><h1>Data retention</h1></div>
        {can("privacy.manage") ? <button className="btn btn-secondary" disabled={!!busy} onClick={() => run()}>Run all now</button> : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!items ? <SkeletonRows rows={8} /> : (
        <div className="table-wrap"><table className="data">
          <thead><tr><SortTh s={s} k="label">Data</SortTh><SortTh s={s} k="days">Kept for</SortTh><SortTh s={s} k="action">Action</SortTh><SortTh s={s} k="due">Due now</SortTh><SortTh s={s} k="last">Last run</SortTh><th><span className="visually-hidden">Actions</span></th></tr></thead>
          <tbody>{sortRows(items, s.sort, { label: (p) => p.label, days: (p) => p.retainDays, action: (p) => (p.action === "DELETE" ? "Delete" : "Anonymise"), due: (p) => p.dueNow, last: (p) => p.lastRunAt }).map((p) => (
            <tr key={p.entity}>
              <td><strong>{p.label}</strong>{!p.isActive ? <> <span className="badge badge-neutral">Off</span></> : null}<div className="small muted" style={{ maxWidth: 460 }}>{p.description}</div><div className="small muted">Legal basis: {p.legalBasis}</div></td>
              <td>{period(p.retainDays)}{p.retainDays !== p.defaultDays ? <div className="small muted">default {period(p.defaultDays)}</div> : null}</td>
              <td>{p.action === "DELETE" ? "Delete" : "Anonymise"}</td>
              <td>{p.dueNow}</td>
              <td className="small">{p.lastRunAt ? <>{new Date(p.lastRunAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}<div className="muted">{p.lastResult?.count ?? 0} record(s)</div></> : <span className="muted">Never</span>}</td>
              <td>{can("privacy.manage") ? <div className="btn-row">
                <button className="btn btn-ghost btn-sm" onClick={() => { setEdit(p); setDays(String(p.retainDays)); setActive(p.isActive); }}>Edit</button>
                <button className="btn btn-ghost btn-sm" disabled={!!busy || !p.isActive || p.dueNow === 0} onClick={() => run(p.entity)}>Run now</button>
              </div> : null}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      <Dialog open={!!edit} onClose={() => setEdit(null)} title={edit ? `Retention: ${edit.label}` : ""}
        footer={<><button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" onClick={async () => {
          try { await api(`/admin/retention/${edit!.entity}`, { method: "PUT", body: { retainDays: Number(days), isActive: active } }); toast("Saved"); setEdit(null); load(); } catch (e) { toast(errorText(e), true); }
        }}>Save</button></>}>
        {edit ? <>
          <TextField label="Keep for (days)" type="number" value={days} onChange={setDays} hint={`Minimum ${edit.minDays} days. Default ${edit.defaultDays} days.`} />
          <Checkbox label="Apply this policy automatically" checked={active} onChange={setActive} hint="When off, the data is kept until you switch it back on." />
        </> : null}
      </Dialog>
    </>
  );
}
