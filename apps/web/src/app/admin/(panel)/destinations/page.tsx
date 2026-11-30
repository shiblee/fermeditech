"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { country } from "@/components/admin/holiday-labels";
import { Icon } from "@/components/Icon";

interface D { id: string; country: string; region: string | null; isCovered: boolean; leadTimeDays: number | null; partnerName: string | null; notes: { nl?: string; en?: string } | null }
const empty = { country: "NL", region: "", isCovered: true, leadTimeDays: "14", partnerName: "", nl: "", en: "" };

export default function Destinations() {
  const can = useCan();
  const toast = useToast();
  const [items, setItems] = useState<D[] | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<(typeof empty & { id?: string }) | null>(null);
  const load = useCallback(() => api("/admin/destinations").then((r) => setItems(r.items)).catch((e) => setError(errorText(e))), []);
  useEffect(() => { void load(); }, [load]);
  return (
    <>
      <div className="page-header">
        <div><p className="small"><a href="/admin/holiday">← Holiday oxygen</a></p><h1>Delivery destinations</h1><p>Where holiday oxygen is delivered. Not covered = handled case by case; availability must then be confirmed with a note.</p></div>
        {can("destinations.create") ? <button className="btn btn-primary" onClick={() => setEdit({ ...empty })}><Icon name="plus" />Add destination</button> : null}
      </div>
      <Alert tone="info">Confirm the list of countries, regions, partners and lead times with Fermeditech (open question Q6).</Alert>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!items ? <SkeletonRows /> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Destination</th><th>Coverage</th><th>Lead time</th><th>Partner</th><th>Note for visitors</th><th /></tr></thead>
            <tbody>{items.map((d) => (
              <tr key={d.id}>
                <td><strong>{country(d.country)}</strong>{d.region ? ` · ${d.region}` : ""}</td>
                <td><span className={`badge badge-${d.isCovered ? "success" : "warning"}`}>{d.isCovered ? "covered" : "case by case"}</span></td>
                <td className="small">{d.leadTimeDays !== null ? `${d.leadTimeDays} days` : "—"}</td>
                <td className="small">{d.partnerName ?? "—"}</td>
                <td className="small">{d.notes?.nl}</td>
                <td>{can("destinations.edit") ? <button className="btn btn-ghost btn-sm" onClick={() => setEdit({ id: d.id, country: d.country, region: d.region ?? "", isCovered: d.isCovered, leadTimeDays: d.leadTimeDays !== null ? String(d.leadTimeDays) : "", partnerName: d.partnerName ?? "", nl: d.notes?.nl ?? "", en: d.notes?.en ?? "" })}>Edit</button> : null}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? "Edit destination" : "Add destination"}
        footer={<>
          {edit?.id && can("destinations.delete") ? <button className="btn btn-danger" style={{ marginRight: "auto" }} onClick={async () => { await api(`/admin/destinations/${edit.id}`, { method: "DELETE" }); toast("Deleted"); setEdit(null); void load(); }}>Delete</button> : null}
          <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
          <button className="btn btn-primary" onClick={async () => {
            const body = { country: edit!.country, region: edit!.region || null, isCovered: edit!.isCovered, leadTimeDays: edit!.leadTimeDays ? Number(edit!.leadTimeDays) : null, partnerName: edit!.partnerName || null, notes: { nl: edit!.nl, en: edit!.en } };
            try { if (edit!.id) await api(`/admin/destinations/${edit!.id}`, { method: "PUT", body }); else await api("/admin/destinations", { body }); toast("Saved"); setEdit(null); void load(); } catch (e) { toast(errorText(e), true); }
          }}>Save</button>
        </>}>
        {edit ? (
          <>
            <div className="grid grid-2" style={{ gap: "0 16px" }}>
              <TextField label="Country code (ISO, 2 letters)" value={edit.country} onChange={(c) => setEdit({ ...edit, country: c.toUpperCase().slice(0, 2) })} hint={edit.country.length === 2 ? country(edit.country) : ""} />
              <TextField label="Region (optional)" value={edit.region} onChange={(region) => setEdit({ ...edit, region })} />
              <TextField label="Lead time (days)" type="number" value={edit.leadTimeDays} onChange={(leadTimeDays) => setEdit({ ...edit, leadTimeDays })} />
              <TextField label="Partner (internal)" value={edit.partnerName} onChange={(partnerName) => setEdit({ ...edit, partnerName })} />
            </div>
            <Checkbox label="Covered (standard delivery area)" checked={edit.isCovered} onChange={(isCovered) => setEdit({ ...edit, isCovered })} />
            <TextField label="Note for visitors (Dutch)" value={edit.nl} onChange={(nl) => setEdit({ ...edit, nl })} max={500} />
            <TextField label="Note for visitors (English)" value={edit.en} onChange={(en) => setEdit({ ...edit, en })} max={500} />
          </>
        ) : null}
      </Dialog>
    </>
  );
}
