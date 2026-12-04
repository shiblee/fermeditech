"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { CONDITION_LABEL } from "@/components/admin/catalogue-constants";
import { Alert, Checkbox, Dialog, Empty, fmtDate, Pagination, SelectField, SkeletonRows, Tabs, TextField, useToast } from "@/components/admin/ui";

interface Unit { id: string; serialNumber: string; condition: string; purpose: string; notes: string; warehouse: { id: string; name: string } | null; product: { id: string; name: string; manufacturer: string }; updatedAt: string }
interface WH { id: string; name: string; address: string; isActive: boolean; units: number }
interface Prod { id: string; name: string }

function InventoryInner() {
  const can = useCan();
  const toast = useToast();
  const sp = useSearchParams();
  const [tab, setTab] = useState("units");
  const [f, setF] = useState({ productId: sp.get("productId") ?? "", condition: sp.get("condition") ?? "", warehouseId: "", q: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Unit[]; total: number; pageCount: number; summary: Record<string, number> } | null>(null);
  const [warehouses, setWarehouses] = useState<WH[]>([]);
  const [products, setProducts] = useState<Prod[]>([]);
  const [unitEdit, setUnitEdit] = useState<{ id?: string; productId: string; warehouseId: string; serialNumber: string; purpose: string; condition: string; notes: string; reference: string } | null>(null);
  const [whEdit, setWhEdit] = useState<{ id?: string; name: string; address: string; isActive: boolean } | null>(null);
  const [moves, setMoves] = useState<{ unit: Unit; items: { id: string; type: string; reference: string | null; createdAt: string }[] } | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/inventory/units?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page]);
  const loadWh = () => api<{ items: WH[] }>("/admin/inventory/warehouses").then((r) => setWarehouses(r.items));
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  useEffect(() => {
    loadWh();
    api<{ items: { id: string; translations: Record<string, { name: string } | null> }[] }>("/admin/products?pageSize=100").then((r) => setProducts(r.items.map((p) => ({ id: p.id, name: p.translations.nl?.name ?? Object.values(p.translations).find(Boolean)?.name ?? "?" }))));
  }, []);

  const saveUnit = async () => {
    if (!unitEdit) return;
    setError("");
    try {
      if (unitEdit.id) await api(`/admin/inventory/units/${unitEdit.id}`, { method: "PUT", body: { condition: unitEdit.condition, warehouseId: unitEdit.warehouseId || null, notes: unitEdit.notes, reference: unitEdit.reference } });
      else await api("/admin/inventory/units", { body: { productId: unitEdit.productId, warehouseId: unitEdit.warehouseId || null, serialNumber: unitEdit.serialNumber, purpose: unitEdit.purpose, notes: unitEdit.notes } });
      toast("Unit saved");
      setUnitEdit(null);
      load();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const saveWh = async () => {
    if (!whEdit) return;
    setError("");
    try {
      if (whEdit.id) await api(`/admin/inventory/warehouses/${whEdit.id}`, { method: "PUT", body: whEdit });
      else await api("/admin/inventory/warehouses", { body: whEdit });
      toast("Warehouse saved");
      setWhEdit(null);
      loadWh();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const showMoves = async (u: Unit) => {
    const r = await api<{ items: { id: string; type: string; reference: string | null; createdAt: string }[] }>(`/admin/inventory/units/${u.id}/movements`);
    setMoves({ unit: u, items: r.items });
  };

  return (
    <>
      <div className="page-header">
        <div><h1>Inventory</h1><p>Physical units with serial numbers. Internal only: warehouse details are never shown on the website.</p></div>
        <div className="btn-row">
          {tab === "units" && can("inventory.create") ? <button className="btn btn-primary" onClick={() => { setError(""); setUnitEdit({ productId: f.productId, warehouseId: "", serialNumber: "", purpose: "RENTAL", condition: "AVAILABLE", notes: "", reference: "" }); }}>Add unit</button> : null}
          {tab === "warehouses" && can("inventory.create") ? <button className="btn btn-primary" onClick={() => { setError(""); setWhEdit({ name: "", address: "", isActive: true }); }}>Add warehouse</button> : null}
        </div>
      </div>
      <Tabs label="Inventory" active={tab} onChange={setTab} tabs={[{ id: "units", label: "Units" }, { id: "warehouses", label: `Warehouses (${warehouses.length})` }]} />
      {error && !unitEdit && !whEdit ? <Alert tone="danger">{error}</Alert> : null}

      {tab === "units" ? (
        <>
          {data ? (
            <div className="grid grid-4" style={{ marginBottom: 16 }}>
              {Object.entries(CONDITION_LABEL).map(([k, v]) => (
                <button key={k} type="button" className="card kpi" style={{ textAlign: "left", cursor: "pointer", outline: f.condition === k ? "3px solid var(--color-primary)" : undefined }} onClick={() => { setF({ ...f, condition: f.condition === k ? "" : k }); setPage(1); }}>
                  <span className="value">{data.summary[k] ?? 0}</span><span className="label">{v}</span>
                </button>
              ))}
            </div>
          ) : null}
          <div className="toolbar">
            <input type="search" aria-label="Search serial number" placeholder="Serial number…" value={f.q} onChange={(e) => { setF({ ...f, q: e.target.value }); setPage(1); }} />
            <select aria-label="Product" value={f.productId} onChange={(e) => { setF({ ...f, productId: e.target.value }); setPage(1); }}><option value="">All products</option>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <select aria-label="Warehouse" value={f.warehouseId} onChange={(e) => { setF({ ...f, warehouseId: e.target.value }); setPage(1); }}><option value="">All warehouses</option>{warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
          </div>
          {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="truck" title="No units">Add the first physical unit with its serial number.</Empty></div> : (
            <>
              <div className="table-wrap">
                <table className="data">
                  <thead><tr><th>Serial number</th><th>Product</th><th>Condition</th><th>Purpose</th><th>Warehouse</th><th>Updated</th><th /></tr></thead>
                  <tbody>
                    {data.items.map((u) => (
                      <tr key={u.id}>
                        <td className="mono">{u.serialNumber}</td>
                        <td>{u.product.name}<div className="muted small">{u.product.manufacturer}</div></td>
                        <td><span className={`badge badge-${u.condition === "AVAILABLE" ? "success" : u.condition === "DAMAGED" ? "danger" : u.condition === "RETIRED" ? "neutral" : "info"}`}>{CONDITION_LABEL[u.condition]}</span></td>
                        <td className="small">{u.purpose.toLowerCase()}</td>
                        <td className="small">{u.warehouse?.name ?? "—"}</td>
                        <td className="small muted">{fmtDate(u.updatedAt)}</td>
                        <td className="btn-row">
                          {can("inventory.edit") && u.condition !== "RETIRED" ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setUnitEdit({ id: u.id, productId: u.product.id, warehouseId: u.warehouse?.id ?? "", serialNumber: u.serialNumber, purpose: u.purpose, condition: u.condition, notes: u.notes, reference: "" }); }}>Update</button> : null}
                          <a className="btn btn-secondary btn-sm" href={`/admin/assignments/units/${u.id}`}>{u.condition === "AVAILABLE" && can("inventory.assign") ? "Assign / history" : "History"}</a>
                          <button className="btn btn-ghost btn-sm" onClick={() => showMoves(u)}>Movements</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
            </>
          )}
        </>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Name</th><th>Address</th><th>Units</th><th>Active</th><th /></tr></thead>
            <tbody>
              {warehouses.length === 0 ? <tr><td colSpan={5} className="muted">No warehouses yet.</td></tr> : warehouses.map((w) => (
                <tr key={w.id}>
                  <td><strong>{w.name}</strong></td><td className="small">{w.address || "—"}</td><td>{w.units}</td><td>{w.isActive ? "Yes" : "No"}</td>
                  <td>{can("inventory.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setWhEdit({ ...w }); }}>Edit</button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={Boolean(unitEdit)} onClose={() => setUnitEdit(null)} title={unitEdit?.id ? `Update unit ${unitEdit.serialNumber}` : "Add unit"} footer={<>
        <button className="btn btn-secondary" onClick={() => setUnitEdit(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={!unitEdit?.productId || !unitEdit?.serialNumber} onClick={saveUnit}>Save</button>
      </>}>
        {unitEdit ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            {!unitEdit.id ? (
              <>
                <SelectField label="Product" value={unitEdit.productId} onChange={(productId) => setUnitEdit({ ...unitEdit, productId })} options={[{ value: "", label: "Choose…" }, ...products.map((p) => ({ value: p.id, label: p.name }))]} />
                <TextField label="Serial number" value={unitEdit.serialNumber} onChange={(serialNumber) => setUnitEdit({ ...unitEdit, serialNumber })} required />
                <SelectField label="Purpose" value={unitEdit.purpose} onChange={(purpose) => setUnitEdit({ ...unitEdit, purpose })} options={[{ value: "RENTAL", label: "Rental fleet" }, { value: "SALE", label: "For sale" }, { value: "LOAN", label: "Loan / replacement" }, { value: "SPARE", label: "Spare" }]} />
              </>
            ) : (
              <>
                <SelectField label="Condition" value={unitEdit.condition} onChange={(condition) => setUnitEdit({ ...unitEdit, condition })} options={Object.entries(CONDITION_LABEL).filter(([value]) => value !== "ASSIGNED" || unitEdit.condition === "ASSIGNED").map(([value, label]) => ({ value, label }))} hint={unitEdit.condition === "ASSIGNED" ? "This unit is with a customer: register the return on its unit page." : "Retiring a unit is permanent."} />
                <TextField label="Reference (optional)" value={unitEdit.reference} onChange={(reference) => setUnitEdit({ ...unitEdit, reference })} hint="e.g. rental or service reference" />
              </>
            )}
            <SelectField label="Warehouse" value={unitEdit.warehouseId} onChange={(warehouseId) => setUnitEdit({ ...unitEdit, warehouseId })} options={[{ value: "", label: "None / on location" }, ...warehouses.filter((w) => w.isActive).map((w) => ({ value: w.id, label: w.name }))]} />
            <TextField label="Notes" value={unitEdit.notes} onChange={(notes) => setUnitEdit({ ...unitEdit, notes })} multiline rows={2} max={500} />
          </>
        ) : null}
      </Dialog>

      <Dialog open={Boolean(whEdit)} onClose={() => setWhEdit(null)} title={whEdit?.id ? "Edit warehouse" : "Add warehouse"} footer={<>
        <button className="btn btn-secondary" onClick={() => setWhEdit(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={!whEdit?.name} onClick={saveWh}>Save</button>
      </>}>
        {whEdit ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <TextField label="Name" value={whEdit.name} onChange={(name) => setWhEdit({ ...whEdit, name })} required />
            <TextField label="Address" value={whEdit.address} onChange={(address) => setWhEdit({ ...whEdit, address })} />
            <Checkbox label="Active" checked={whEdit.isActive} onChange={(isActive) => setWhEdit({ ...whEdit, isActive })} />
          </>
        ) : null}
      </Dialog>

      <Dialog open={Boolean(moves)} onClose={() => setMoves(null)} title={`Stock movements · ${moves?.unit.serialNumber ?? ""}`}>
        {moves ? (moves.items.length ? (
          <ol style={{ paddingLeft: 20 }}>{moves.items.map((m) => <li key={m.id}><strong>{m.type.toLowerCase().replace(/_/g, " ")}</strong> · {fmtDate(m.createdAt)}{m.reference ? ` · ${m.reference}` : ""}</li>)}</ol>
        ) : <p className="muted">No movements.</p>) : null}
      </Dialog>
    </>
  );
}

export default function InventoryPage() {
  return <Suspense><InventoryInner /></Suspense>;
}
