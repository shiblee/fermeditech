"use client";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, SkeletonRows } from "@/components/admin/ui";
import { AiSummaryPanel, ConditionBadge, FlagBadges, fmtDay, type Flag } from "@/components/units/UnitViews";

interface U {
  id: string; serialNumber: string; condition: string; product: { id: string; name: string }; assignments: number; flags: Flag[];
  current: { reference: string; customer: { reference: string; city: string }; assignedAt: string; expectedReturnAt: string | null } | null;
}

function Inner() {
  const productId = useSearchParams().get("productId") ?? "";
  const [q, setQ] = useState("");
  const [items, setItems] = useState<U[] | null>(null);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const t = setTimeout(() => {
      const qs = new URLSearchParams();
      if (productId) qs.set("productId", productId);
      if (q) qs.set("q", q);
      api<{ items: U[] }>(`/manufacturer/units?${qs}`).then((r) => setItems(r.items)).catch((e) => setError(errorText(e)));
    }, 200);
    return () => clearTimeout(t);
  }, [productId, q]);
  useEffect(() => { api<{ aiEnabled: boolean }>("/manufacturer/overview").then((r) => setAiEnabled(r.aiEnabled)).catch(() => {}); }, []);
  const productName = productId ? items?.[0]?.product.name : "";

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{productName ? `Units · ${productName}` : "Units"}</h1>
          <p>Every unit of your products at Fermeditech, by serial number. {productId ? <a href="/manufacturer/units">Show all products</a> : null}</p>
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {productId ? <div style={{ marginBottom: 16 }}><AiSummaryPanel endpoint="/manufacturer/insights" body={{ productId }} enabled={aiEnabled} title="AI analysis of this product" /></div> : null}
      <div className="toolbar"><input type="search" aria-label="Search serial number" placeholder="Serial number…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {!items ? <SkeletonRows /> : !items.length ? <div className="card"><Empty icon="device" title="No units">No units match.</Empty></div> : (
        <div className="table-wrap" role="region" aria-label="Units" tabIndex={0}>
          <table className="data">
            <thead><tr><th>Serial number</th><th>Product</th><th>Status</th><th>Customer now</th><th>Times assigned</th><th>Warnings</th></tr></thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.id}>
                  <td><a className="mono" href={`/manufacturer/units/${u.id}`}>{u.serialNumber}</a></td>
                  <td className="small">{u.product.name}</td>
                  <td><ConditionBadge condition={u.condition} /></td>
                  <td className="small">{u.current ? <><span className="mono">{u.current.customer.reference}</span> · {u.current.customer.city || "—"}<div className="muted">since {fmtDay(u.current.assignedAt)}{u.current.expectedReturnAt ? ` · back ${fmtDay(u.current.expectedReturnAt)}` : ""}</div></> : "—"}</td>
                  <td>{u.assignments}</td>
                  <td><FlagBadges flags={u.flags} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
export default function ManufacturerUnits() { return <Suspense><Inner /></Suspense>; }
