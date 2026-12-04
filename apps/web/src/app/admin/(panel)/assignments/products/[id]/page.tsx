"use client";
import { use, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Empty, SkeletonRows } from "@/components/admin/ui";
import { AiSummaryPanel, AskAi, ConditionBadge, FlagBadges, fmtDay, Timeline, type Flag, type UnitEvent } from "@/components/units/UnitViews";

interface Data {
  product: { id: string; name: string; modelNumber: string; sku: string; manufacturer: { id: string; name: string } };
  units: { id: string; serialNumber: string; condition: string; assignments: number; flags: Flag[]; current: { reference: string; customer: { id: string; name: string; reference: string; city: string }; assignedAt: string; expectedReturnAt: string | null } | null }[];
  events: UnitEvent[];
  aiEnabled: boolean;
}

export default function ProductHistoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Data>(`/admin/assignments/products/${id}`).then(setD).catch((e) => setError(errorText(e))); }, [id]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!d) return <SkeletonRows rows={8} />;
  const count = (c: string) => d.units.filter((u) => u.condition === c).length;

  return (
    <>
      <nav className="small muted" aria-label="Breadcrumb" style={{ marginBottom: 8 }}><a href="/admin/assignments">Assignments</a> › {d.product.name}</nav>
      <div className="page-header">
        <div>
          <h1>{d.product.name}</h1>
          <p>{d.product.manufacturer.name}{d.product.modelNumber ? ` · model ${d.product.modelNumber}` : ""}{d.product.sku ? ` · SKU ${d.product.sku}` : ""} — complete history of every unit.</p>
        </div>
        <div className="btn-row">
          {can("inventory.create") ? <a className="btn btn-secondary" href={`/admin/inventory?productId=${d.product.id}`}>Add or manage units</a> : null}
          <a className="btn btn-secondary" href={`/admin/products/${d.product.id}`}>Edit product</a>
        </div>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        {[["Units", d.units.length], ["Available", count("AVAILABLE")], ["With customers", count("ASSIGNED")], ["With warning signs", d.units.filter((u) => u.flags.length).length]].map(([l, v]) => (
          <div key={l} className="card kpi"><span className="value">{v}</span><span className="label">{l}</span></div>
        ))}
      </div>

      <div style={{ display: "grid", gap: 16 }}>
        <AiSummaryPanel endpoint="/admin/assignments/insights" body={{ productId: d.product.id }} enabled={d.aiEnabled} title="AI analysis of this product" />
        <AskAi endpoint="/admin/assignments/ask" extra={{ productId: d.product.id }} enabled={d.aiEnabled} examples={["Which unit has been returned most often?", "How long do customers usually keep this product?"]} />
      </div>

      <div className="split-2" style={{ marginTop: 16 }}>
        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Units</h2>
          {!d.units.length ? <Empty icon="truck" title="No units yet">Add units with their serial numbers on the Inventory page, then assign them to customers here.</Empty> : (
            <div className="table-wrap" role="region" aria-label="Units" tabIndex={0}>
              <table className="data">
                <thead><tr><th>Serial number</th><th>Status</th><th>Customer now</th><th>Times assigned</th><th>Warnings</th><th /></tr></thead>
                <tbody>
                  {d.units.map((u) => (
                    <tr key={u.id}>
                      <td><a className="mono" href={`/admin/assignments/units/${u.id}`}>{u.serialNumber}</a></td>
                      <td><ConditionBadge condition={u.condition} /></td>
                      <td>{u.current ? <><a href={`/admin/customers/${u.current.customer.id}`}>{u.current.customer.name}</a><div className="small muted">{u.current.customer.reference} · since {fmtDay(u.current.assignedAt)}</div></> : "—"}</td>
                      <td>{u.assignments}</td>
                      <td><FlagBadges flags={u.flags} /></td>
                      <td><a className="btn btn-secondary btn-sm" href={`/admin/assignments/units/${u.id}`}>{u.condition === "AVAILABLE" && can("inventory.assign") ? "Assign" : u.current && can("inventory.assign") ? "Return" : "Open"}</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Activity</h2>
          <Timeline events={d.events} showUnit={(e) => e.unit ? <a className="mono" href={`/admin/assignments/units/${e.unit.id}`}>{e.unit.serialNumber}</a> : null} />
        </section>
      </div>
    </>
  );
}
