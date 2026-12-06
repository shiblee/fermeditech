"use client";
// Manufacturer area → product: every unit Fermeditech has of this product, where it is now (city), since when,
// when it is expected back, and the history of all units. No personal data of the people who have the units.
import { use, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, SkeletonRows } from "@/components/admin/ui";
import { PURPOSE_LABEL } from "@/components/admin/catalogue-constants";
import { ConditionBadge, fmtDay, Timeline, type UnitEvent } from "@/components/units/UnitViews";
import { ManufacturerShell } from "@/components/manufacturer/ManufacturerShell";

interface Current { reference: string; city: string; assignedAt: string; expectedReturnAt: string | null; days: number; overdue: boolean }
interface Data {
  product: { id: string; name: string; modelNumber: string };
  units: { id: string; serialNumber: string; condition: string; purpose: string; since: string; timesAssigned: number; current: Current | null }[];
  events: UnitEvent[];
}

function ProductUnits({ id }: { id: string }) {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Data>(`/manufacturer/products/${id}`).then(setD).catch((e) => setError(errorText(e))); }, [id]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!d) return <SkeletonRows rows={8} />;

  return (
    <>
      <nav className="small muted" aria-label="Breadcrumb" style={{ marginBottom: 8 }}><a href="/manufacturer">Products</a> › {d.product.name}</nav>
      <div className="page-header"><div><h1>{d.product.name}</h1>{d.product.modelNumber ? <p>Model {d.product.modelNumber}</p> : null}</div></div>
      <section className="card">
        <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Units</h2>
        {!d.units.length ? <Empty icon="truck" title="No units yet">Fermeditech has no units of this product registered yet.</Empty> : (
          <div className="table-wrap" role="region" aria-label="Units" tabIndex={0}>
            <table className="data">
              <thead><tr><th>Serial number</th><th>Status</th><th>Location now</th><th>Since</th><th>Expected back</th><th>Times assigned</th><th /></tr></thead>
              <tbody>
                {d.units.map((u) => (
                  <tr key={u.id}>
                    <td><a className="mono" href={`/manufacturer/units/${u.id}`}>{u.serialNumber}</a><div className="small muted">{PURPOSE_LABEL[u.purpose] ?? u.purpose}</div></td>
                    <td><ConditionBadge condition={u.condition} /></td>
                    <td className="small">{u.current ? (u.current.city || "Location not recorded") : "At Fermeditech"}</td>
                    <td className="small">{u.current ? <>{fmtDay(u.current.assignedAt)}<div className="muted">{u.current.days} day(s)</div></> : "—"}</td>
                    <td className="small">{u.current ? <>{fmtDay(u.current.expectedReturnAt)}{u.current.overdue ? <> <span className="badge badge-danger">overdue</span></> : null}</> : "—"}</td>
                    <td>{u.timesAssigned}</td>
                    <td><a className="btn btn-secondary btn-sm" href={`/manufacturer/units/${u.id}`}>History</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <section className="card" style={{ marginTop: 16 }}>
        <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>History of all units</h2>
        <Timeline events={d.events} showUnit={(e) => e.unit ? <a className="mono" href={`/manufacturer/units/${e.unit.id}`}>{e.unit.serialNumber}</a> : null} />
      </section>
    </>
  );
}

export default function ManufacturerProduct({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <ManufacturerShell>{() => <ProductUnits id={id} />}</ManufacturerShell>;
}
