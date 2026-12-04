"use client";
import { use, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, SkeletonRows } from "@/components/admin/ui";
import { AiSummaryPanel, AssignmentsTable, ConditionBadge, FlagList, fmtDay, StatTiles, Timeline, type UnitHistory } from "@/components/units/UnitViews";

export default function ManufacturerUnit({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [h, setH] = useState<UnitHistory | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<UnitHistory>(`/manufacturer/units/${id}`).then(setH).catch((e) => setError(errorText(e))); }, [id]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!h) return <SkeletonRows rows={8} />;
  const cur = h.current;
  return (
    <>
      <nav className="small muted" aria-label="Breadcrumb" style={{ marginBottom: 8 }}><a href="/manufacturer/units">Units</a> › <a href={`/manufacturer/units?productId=${h.product.id}`}>{h.product.name}</a> › {h.unit.serialNumber}</nav>
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}><span className="mono">{h.unit.serialNumber}</span> <ConditionBadge condition={h.unit.condition} /></h1>
          <p>{h.product.name}{h.product.modelNumber ? ` (${h.product.modelNumber})` : ""} · at Fermeditech since {fmtDay(h.unit.createdAt)}</p>
        </div>
      </div>
      {cur ? (
        <Alert tone={cur.overdue ? "warning" : "info"}>
          With customer <span className="mono">{cur.customer.reference}</span> in {cur.customer.city || "an undisclosed city"} since {fmtDay(cur.assignedAt)} ({cur.days} day(s))
          {cur.expectedReturnAt ? <> · expected back {fmtDay(cur.expectedReturnAt)}{cur.overdue ? <strong> (overdue)</strong> : null}</> : null}
        </Alert>
      ) : null}
      <StatTiles h={h} />
      <FlagList flags={h.flags} />
      <div style={{ marginTop: 16 }}><AiSummaryPanel endpoint="/manufacturer/insights" body={{ unitId: h.unit.id }} enabled={h.aiEnabled} /></div>
      <div className="split-2" style={{ marginTop: 16 }}>
        <section className="card"><h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Assignments</h2><AssignmentsTable items={h.assignments} /></section>
        <section className="card"><h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Timeline</h2><Timeline events={h.events} /></section>
      </div>
    </>
  );
}
