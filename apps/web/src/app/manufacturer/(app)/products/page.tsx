"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, SkeletonRows } from "@/components/admin/ui";
import { CONDITION_LABEL } from "@/components/admin/catalogue-constants";

interface P { id: string; name: string; modelNumber: string; sku: string; units: number; byCondition: Record<string, number> }

export default function ManufacturerProducts() {
  const [items, setItems] = useState<P[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<{ items: P[] }>("/manufacturer/products").then((r) => setItems(r.items)).catch((e) => setError(errorText(e))); }, []);
  return (
    <>
      <div className="page-header"><div><h1>Products</h1><p>Your products in the Fermeditech range and how many units of each we hold.</p></div></div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!items ? <SkeletonRows /> : !items.length ? <div className="card"><Empty icon="cart" title="No products yet">Fermeditech has not added any of your products yet.</Empty></div> : (
        <div className="table-wrap" role="region" aria-label="Products" tabIndex={0}>
          <table className="data">
            <thead><tr><th>Product</th><th>Units</th><th>By status</th><th /></tr></thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td><strong>{p.name}</strong><div className="small muted">{[p.modelNumber && `model ${p.modelNumber}`, p.sku && `SKU ${p.sku}`].filter(Boolean).join(" · ") || "—"}</div></td>
                  <td>{p.units}</td>
                  <td className="small">{Object.entries(p.byCondition).map(([c, n]) => `${CONDITION_LABEL[c] ?? c} ${n}`).join(" · ") || "—"}</td>
                  <td>{p.units ? <a className="btn btn-secondary btn-sm" href={`/manufacturer/units?productId=${p.id}`}>View units</a> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
