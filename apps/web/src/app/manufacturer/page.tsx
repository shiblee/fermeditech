"use client";
// Manufacturer area home (D50): the manufacturer's products with how many units Fermeditech has of each and
// where they are now. Each product opens the units and their complete history.
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, SkeletonRows } from "@/components/admin/ui";
import { SortTh, sortRows, useSort } from "@/components/admin/sort";
import { ManufacturerShell, type ManufacturerMe } from "@/components/manufacturer/ManufacturerShell";

interface Row { id: string; name: string; modelNumber: string; isActive: boolean; units: number; available: number; assigned: number; inMaintenance: number; overdue: number }

function Products({ me }: { me: ManufacturerMe }) {
  const [items, setItems] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const s = useSort();
  useEffect(() => { api<{ items: Row[] }>("/manufacturer/products").then((r) => setItems(r.items)).catch((e) => setError(errorText(e))); }, []);
  const sum = (k: keyof Row) => (items ?? []).reduce((s, r) => s + Number(r[k]), 0);

  return (
    <>
      <div className="page-header"><div><h1>Welcome, {me.manufacturer.name}</h1></div></div>
      {error ? <Alert tone="danger">{error}</Alert> : !items ? <SkeletonRows rows={6} /> : (
        <>
          <div className="grid grid-4" style={{ marginBottom: 16 }}>
            {([["Units", sum("units")], ["Available", sum("available")], ["Assigned", sum("assigned")], ["In maintenance or damaged", sum("inMaintenance")]] as const).map(([l, v]) => (
              <div key={l} className="card kpi"><span className="value">{v}</span><span className="label">{l}</span></div>
            ))}
          </div>
          {sum("overdue") > 0 ? <Alert tone="warning">{sum("overdue")} unit(s) past the expected return date.</Alert> : null}
          <section className="card">
            <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Products</h2>
            {!items.length ? <Empty icon="truck" title="No products yet">Fermeditech has no products of yours in its catalogue yet.</Empty> : (
              <div className="table-wrap" role="region" aria-label="Products" tabIndex={0}>
                <table className="data">
                  <thead><tr><SortTh s={s} k="name">Product</SortTh><SortTh s={s} k="units">Units</SortTh><SortTh s={s} k="available">Available</SortTh><SortTh s={s} k="assigned">Assigned</SortTh><SortTh s={s} k="maintenance">Maintenance / damaged</SortTh><th /></tr></thead>
                  <tbody>
                    {sortRows(items, s.sort, { name: (p) => p.name, units: (p) => p.units, available: (p) => p.available, assigned: (p) => p.assigned, maintenance: (p) => p.inMaintenance }).map((p) => (
                      <tr key={p.id}>
                        <td><a href={`/manufacturer/products/${p.id}`}><strong>{p.name}</strong></a>{p.modelNumber ? <div className="small muted">Model {p.modelNumber}</div> : null}</td>
                        <td>{p.units}</td>
                        <td>{p.available}</td>
                        <td>{p.assigned}{p.overdue ? <> <span className="badge badge-danger">{p.overdue} overdue</span></> : null}</td>
                        <td>{p.inMaintenance}</td>
                        <td><a className="btn btn-secondary btn-sm" href={`/manufacturer/products/${p.id}`}>Units &amp; history</a></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  );
}

export default function ManufacturerHome() {
  return <ManufacturerShell>{(me) => <Products me={me} />}</ManufacturerShell>;
}
