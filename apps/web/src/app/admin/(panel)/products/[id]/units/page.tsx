"use client";
// Products → Units, assignments & history: every physical unit of one product (serial number, condition),
// where each one is now, and the complete history. Replaces the separate Inventory and
// Assignments sections.
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { CONDITION_LABEL, PURPOSE_LABEL } from "@/components/admin/catalogue-constants";
import { Alert, Dialog, Empty, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { SortTh, sortRows, useSort } from "@/components/admin/sort";
import { AiSummaryPanel, AskAi, ConditionBadge, FlagBadges, fmtDay, Timeline, type Flag, type UnitEvent } from "@/components/units/UnitViews";

interface Current { reference: string; assignedAt: string; expectedReturnAt: string | null; overdue: boolean; contact: { name: string; street: string; postalCode: string; city: string } }
interface Unit { id: string; serialNumber: string; condition: string; purpose: string; notes: string; assignments: number; flags: Flag[]; current: Current | null }
interface Data {
  product: { id: string; name: string; modelNumber: string; sku: string; manufacturer: { id: string; name: string } };
  units: Unit[];
  events: UnitEvent[];
  aiEnabled: boolean;
}
type UnitEdit = { id?: string; serialNumber: string; condition: string; notes: string; reference: string };

const location = (c: Current["contact"]) => [c.street, [c.postalCode, c.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");

export default function ProductUnitsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [unitEdit, setUnitEdit] = useState<UnitEdit | null>(null);
  const [dlgError, setDlgError] = useState("");
  const s = useSort();

  const load = useCallback(() => api<Data>(`/admin/assignments/products/${id}`).then(setD).catch((e) => setError(errorText(e))), [id]);
  useEffect(() => { void load(); }, [load]);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!d) return <SkeletonRows rows={8} />;
  const count = (...c: string[]) => d.units.filter((u) => c.includes(u.condition)).length;

  const saveUnit = async () => {
    if (!unitEdit) return;
    setDlgError("");
    try {
      if (unitEdit.id) await api(`/admin/inventory/units/${unitEdit.id}`, { method: "PUT", body: { condition: unitEdit.condition, notes: unitEdit.notes, reference: unitEdit.reference } });
      else await api("/admin/inventory/units", { body: { productId: id, serialNumber: unitEdit.serialNumber, notes: unitEdit.notes } });
      toast(unitEdit.id ? "Unit updated" : "Unit added");
      setUnitEdit(null);
      void load();
    } catch (e) { setDlgError(errorText(e)); }
  };

  return (
    <>
      <nav className="small muted" aria-label="Breadcrumb" style={{ marginBottom: 8 }}><a href="/admin/products">Products</a> › <a href={`/admin/products/${d.product.id}`}>{d.product.name}</a> › Units, assignments &amp; history</nav>
      <div className="page-header">
        <div>
          <h1>{d.product.name}</h1>
          <p>{d.product.manufacturer.name}{d.product.modelNumber ? ` · model ${d.product.modelNumber}` : ""}{d.product.sku ? ` · SKU ${d.product.sku}` : ""}</p>
        </div>
        <div className="btn-row">
          {can("inventory.create") ? <button className="btn btn-primary" onClick={() => { setDlgError(""); setUnitEdit({ serialNumber: "", condition: "AVAILABLE", notes: "", reference: "" }); }}>Add unit</button> : null}
        </div>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        {[["Units", d.units.length], ["Available", count("AVAILABLE")], ["Assigned", count("ASSIGNED")], ["In maintenance or damaged", count("IN_MAINTENANCE", "DAMAGED")]].map(([l, v]) => (
          <div key={l} className="card kpi"><span className="value">{v}</span><span className="label">{l}</span></div>
        ))}
      </div>
      {d.units.some((u) => u.current?.overdue) ? <Alert tone="danger">{d.units.filter((u) => u.current?.overdue).length} unit(s) past the expected return date.</Alert> : null}

      <section className="card">
        <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Units</h2>
        {!d.units.length ? <Empty icon="truck" title="No units yet">Add each physical unit with its serial number, then assign it to a customer.</Empty> : (
          <div className="table-wrap" role="region" aria-label="Units" tabIndex={0}>
            <table className="data">
              <thead><tr><SortTh s={s} k="serial">Serial number</SortTh><SortTh s={s} k="status">Status</SortTh><SortTh s={s} k="where">Where now</SortTh><SortTh s={s} k="since">Since</SortTh><SortTh s={s} k="expected">Expected back</SortTh><SortTh s={s} k="times">Times assigned</SortTh><SortTh s={s} k="warnings">Warnings</SortTh><th /></tr></thead>
              <tbody>
                {sortRows(d.units, s.sort, { serial: (u) => u.serialNumber, status: (u) => u.condition, where: (u) => (u.current ? u.current.contact.name : "At Fermeditech"), since: (u) => u.current?.assignedAt, expected: (u) => u.current?.expectedReturnAt, times: (u) => u.assignments, warnings: (u) => u.flags.length || null }).map((u) => (
                  <tr key={u.id}>
                    <td><a className="mono" href={`/admin/products/${id}/units/${u.id}`}>{u.serialNumber}</a><div className="small muted">{PURPOSE_LABEL[u.purpose] ?? u.purpose}</div></td>
                    <td><ConditionBadge condition={u.condition} /></td>
                    <td className="small">{u.current ? <><strong>{u.current.contact.name}</strong><div className="muted">{location(u.current.contact) || "No address"}</div></> : <span className="muted">At Fermeditech</span>}</td>
                    <td className="small">{u.current ? fmtDay(u.current.assignedAt) : "—"}</td>
                    <td className="small">{u.current ? <>{fmtDay(u.current.expectedReturnAt)}{u.current.overdue ? <> <span className="badge badge-danger">overdue</span></> : null}</> : "—"}</td>
                    <td>{u.assignments}</td>
                    <td><FlagBadges flags={u.flags} /></td>
                    <td className="btn-row">
                      <a className="btn btn-secondary btn-sm" href={`/admin/products/${id}/units/${u.id}`}>{u.condition === "AVAILABLE" && can("inventory.assign") ? "Assign" : u.current && can("inventory.assign") ? "Return" : "History"}</a>
                      {can("inventory.edit") && u.condition !== "RETIRED" ? <button className="btn btn-ghost btn-sm" onClick={() => { setDlgError(""); setUnitEdit({ id: u.id, serialNumber: u.serialNumber, condition: u.condition, notes: u.notes, reference: "" }); }}>Update</button> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div style={{ display: "grid", gap: 16, marginTop: 16 }}>
        <AiSummaryPanel endpoint="/admin/assignments/insights" body={{ productId: d.product.id }} enabled={d.aiEnabled} title="AI analysis of this product" />
        <AskAi endpoint="/admin/assignments/ask" extra={{ productId: d.product.id }} enabled={d.aiEnabled} examples={["Which unit has been returned most often?", "How long do customers usually keep this product?"]} />
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>History of all units</h2>
        <Timeline events={d.events} showUnit={(e) => e.unit ? <a className="mono" href={`/admin/products/${id}/units/${e.unit.id}`}>{e.unit.serialNumber}</a> : null} />
      </section>

      <Dialog open={Boolean(unitEdit)} onClose={() => setUnitEdit(null)} title={unitEdit?.id ? `Update unit ${unitEdit.serialNumber}` : "Add unit"} footer={<>
        <button className="btn btn-secondary" onClick={() => setUnitEdit(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={!unitEdit?.serialNumber.trim()} onClick={saveUnit}>Save</button>
      </>}>
        {unitEdit ? (
          <>
            {dlgError ? <Alert tone="danger">{dlgError}</Alert> : null}
            {!unitEdit.id ? (
              <>
                <TextField label="Serial number" value={unitEdit.serialNumber} onChange={(serialNumber) => setUnitEdit({ ...unitEdit, serialNumber })} required />
              </>
            ) : (
              <>
                <SelectField label="Condition" value={unitEdit.condition} onChange={(condition) => setUnitEdit({ ...unitEdit, condition })}
                  options={Object.entries(CONDITION_LABEL).filter(([value]) => value !== "ASSIGNED" || unitEdit.condition === "ASSIGNED").map(([value, label]) => ({ value, label }))}
                  hint={unitEdit.condition === "ASSIGNED" ? "This unit is assigned: register the return on its unit page." : "Every change is recorded in the unit's history. Retiring a unit is permanent."} />
                <TextField label="Reason or reference (optional)" value={unitEdit.reference} onChange={(reference) => setUnitEdit({ ...unitEdit, reference })} hint="Shown in the history, e.g. a service reference." />
              </>
            )}
            <TextField label="Notes" value={unitEdit.notes} onChange={(notes) => setUnitEdit({ ...unitEdit, notes })} multiline rows={2} max={500} />
          </>
        ) : null}
      </Dialog>

    </>
  );
}
