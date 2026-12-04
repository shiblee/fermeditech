"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, SkeletonRows } from "@/components/admin/ui";
import { CONDITION_LABEL } from "@/components/admin/catalogue-constants";
import { AiSummaryPanel, AskAi, ConditionBadge, FlagBadges, Timeline, type Flag, type UnitEvent } from "@/components/units/UnitViews";

interface Overview {
  manufacturer: { name: string };
  counts: { products: number; units: number; withCustomers: number; overdue: number; flagged: number };
  byCondition: Record<string, number>;
  flagged: { id: string; serialNumber: string; product: string; condition: string; flags: Flag[] }[];
  events: UnitEvent[];
  aiEnabled: boolean;
}

export default function ManufacturerOverview() {
  const [d, setD] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<Overview>("/manufacturer/overview").then(setD).catch((e) => setError(errorText(e))); }, []);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!d) return <SkeletonRows rows={8} />;
  const kpis = [
    { label: "Products", value: d.counts.products, href: "/manufacturer/products" },
    { label: "Units at Fermeditech", value: d.counts.units, href: "/manufacturer/units" },
    { label: "With customers now", value: d.counts.withCustomers, href: "/manufacturer/units" },
    { label: "Overdue returns", value: d.counts.overdue, bad: d.counts.overdue > 0 },
  ];
  return (
    <>
      <div className="page-header">
        <div><h1>{d.manufacturer.name}</h1><p>Your products at Fermeditech: where every unit is and everything that happened to it.</p></div>
      </div>
      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        {kpis.map((k) => {
          const inner = <><span className="value" style={k.bad ? { color: "var(--color-danger)" } : undefined}>{k.value}</span><span className="label">{k.label}</span></>;
          return k.href ? <a key={k.label} href={k.href} className="card kpi" style={{ textDecoration: "none" }}>{inner}</a> : <div key={k.label} className="card kpi">{inner}</div>;
        })}
      </div>
      {d.counts.units ? (
        <p className="small muted" style={{ marginTop: -4 }}>By status: {Object.entries(d.byCondition).map(([c, n]) => `${CONDITION_LABEL[c] ?? c} ${n}`).join(" · ")}</p>
      ) : null}
      <div style={{ display: "grid", gap: 16 }}>
        <AiSummaryPanel endpoint="/manufacturer/insights" body={{}} enabled={d.aiEnabled} title="AI analysis of your fleet" />
        <AskAi endpoint="/manufacturer/ask" enabled={d.aiEnabled} examples={["Which of my units came back for maintenance?", "How long do customers keep my products?", "Which units are with customers now?"]} />
      </div>
      <div className="split-2" style={{ marginTop: 16 }}>
        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Latest activity</h2>
          <Timeline events={d.events} showUnit={(e) => e.unit ? <a className="mono" href={`/manufacturer/units/${e.unit.id}`}>{e.unit.serialNumber}</a> : null} />
        </section>
        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Needs attention</h2>
          {d.flagged.length ? (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
              {d.flagged.map((u) => (
                <li key={u.id}>
                  <a className="mono" href={`/manufacturer/units/${u.id}`}>{u.serialNumber}</a> <ConditionBadge condition={u.condition} />
                  <div className="small muted">{u.product}</div>
                  <FlagBadges flags={u.flags} />
                </li>
              ))}
            </ul>
          ) : <p className="muted">No warning signs. All units look healthy.</p>}
        </section>
      </div>
    </>
  );
}
