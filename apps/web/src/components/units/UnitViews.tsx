"use client";
// Views for unit history in the admin panel.
import { useState, type ReactNode } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, fmtDate } from "@/components/admin/ui";
import { SortTh, sortRows, useSort } from "@/components/admin/sort";
import { CONDITION_LABEL } from "@/components/admin/catalogue-constants";
import { Icon } from "@/components/Icon";

export interface Flag { code: string; severity: "high" | "medium" | "low"; message: string }
export interface UnitEvent { id: string; type: string; at: string; headline: string; details: string[]; unit?: { id: string; serialNumber: string; product: string } }
export interface Assignment {
  id: string; reference: string; assignedAt: string; expectedReturnAt: string | null; returnedAt: string | null; returnCondition: string | null; days: number; overdue: boolean;
  contact: { name: string; email: string; phone: string; street: string; postalCode: string; city: string }; notes?: string; returnNotes?: string;
}
export interface UnitHistory {
  unit: { id: string; serialNumber: string; condition: string; purpose: string; createdAt: string; notes?: string };
  product: { id: string; name: string; modelNumber: string; sku: string; manufacturer: string };
  stats: { assignments: number; daysAssigned: number; utilisation: number; returns: number };
  current: Assignment | null;
  assignments: Assignment[];
  events: UnitEvent[];
  flags: Flag[];
  aiEnabled: boolean;
}
export interface AiSummary { summary: string; highlights: string[]; risks: { title: string; detail: string; severity: "high" | "medium" | "low" }[]; recommendations: string[] }

export const fmtDay = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");

export function ConditionBadge({ condition }: { condition: string }) {
  const tone = condition === "AVAILABLE" ? "success" : condition === "DAMAGED" ? "danger" : condition === "IN_MAINTENANCE" ? "warning" : condition === "RETIRED" ? "neutral" : "info";
  return <span className={`badge badge-${tone}`}>{CONDITION_LABEL[condition] ?? condition}</span>;
}

const SEVERITY_TONE = { high: "danger", medium: "warning", low: "neutral" } as const;

export function FlagBadges({ flags }: { flags: Flag[] }) {
  if (!flags.length) return <span className="muted small">—</span>;
  return (
    <span className="btn-row" style={{ gap: 4 }}>
      {flags.map((f) => <span key={f.code} className={`badge badge-${SEVERITY_TONE[f.severity]}`} title={f.message}>{f.code.toLowerCase().replace(/_/g, " ")}</span>)}
    </span>
  );
}

export function FlagList({ flags }: { flags: Flag[] }) {
  if (!flags.length) return null;
  return (
    <div className="card" style={{ borderLeft: "4px solid var(--color-warning-text)" }}>
      <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Warning signs</h2>
      <ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>
        {flags.map((f) => <li key={f.code}><span className={`badge badge-${SEVERITY_TONE[f.severity]}`}>{f.severity}</span> {f.message}</li>)}
      </ul>
    </div>
  );
}

const EVENT_ICON: Record<string, string> = { RECEIVED: "plus", ASSIGNED: "user", RETURNED: "arrowRight", CONDITION_CHANGED: "wrench", MOVED: "truck", NOTE: "mail", EXPECTED_RETURN_CHANGED: "calendar" };

export function Timeline({ events, showUnit }: { events: UnitEvent[]; showUnit?: (e: UnitEvent) => ReactNode }) {
  if (!events.length) return <p className="muted">No activity yet.</p>;
  return (
    <ol className="unit-timeline">
      {events.map((e) => (
        <li key={e.id} data-type={e.type}>
          <span className="dot" aria-hidden="true"><Icon name={EVENT_ICON[e.type] ?? "info"} /></span>
          <div>
            <div><strong>{e.headline}</strong>{showUnit ? <> · {showUnit(e)}</> : null}</div>
            {e.details.length ? <div className="small muted">{e.details.join(" · ")}</div> : null}
            <div className="small muted">
              {fmtDate(e.at)}
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function StatTiles({ h }: { h: UnitHistory }) {
  const tiles = [
    { label: "Assignments", value: h.stats.assignments },
    { label: "Days assigned", value: h.stats.daysAssigned },
    { label: "Utilisation", value: `${h.stats.utilisation}%` },
    { label: "Returns", value: h.stats.returns },
  ];
  return (
    <div className="grid grid-4" style={{ marginBottom: 16 }}>
      {tiles.map((t) => <div key={t.label} className="card kpi"><span className="value">{t.value}</span><span className="label">{t.label}</span></div>)}
    </div>
  );
}

/** "Explain this history" — asks the AI for a summary with risks and next steps. */
export function AiSummaryPanel({ endpoint, body, enabled, title = "AI analysis" }: { endpoint: string; body: object; enabled: boolean; title?: string }) {
  const [busy, setBusy] = useState(false);
  const [out, setOut] = useState<AiSummary | null>(null);
  const [error, setError] = useState("");
  if (!enabled) return null;
  const run = async () => {
    setBusy(true); setError("");
    try { setOut(await api<AiSummary>(endpoint, { body })); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <section className="card ai-panel" aria-labelledby="ai-summary-title">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
        <h2 id="ai-summary-title" style={{ margin: 0, fontSize: "1.125rem", display: "flex", gap: 8, alignItems: "center" }}><Icon name="lightbulb" /> {title}</h2>
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={run}>{busy ? "Analysing…" : out ? "Refresh" : "Analyse history"}</button>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!out && !busy && !error ? <p className="muted small" style={{ marginBottom: 0 }}>Get a plain-language summary of this history, with warning signs and suggested next steps. Names and contact details are never shared with the AI; it only sees assignment references and cities.</p> : null}
      {busy ? <div aria-busy="true" className="skeleton" style={{ height: 60, marginTop: 12 }} /> : null}
      {out && !busy ? (
        <div aria-live="polite" style={{ marginTop: 12, display: "grid", gap: 12 }}>
          <p style={{ margin: 0 }}>{out.summary}</p>
          {out.highlights.length ? <div><strong className="small">Highlights</strong><ul style={{ margin: "4px 0 0", paddingLeft: 20 }}>{out.highlights.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null}
          {out.risks.length ? (
            <div><strong className="small">Risks</strong>
              <ul style={{ margin: "4px 0 0", paddingLeft: 20, display: "grid", gap: 4 }}>{out.risks.map((r, i) => <li key={i}><span className={`badge badge-${SEVERITY_TONE[r.severity]}`}>{r.severity}</span> <strong>{r.title}</strong>: {r.detail}</li>)}</ul>
            </div>
          ) : null}
          {out.recommendations.length ? <div><strong className="small">Suggested next steps</strong><ul style={{ margin: "4px 0 0", paddingLeft: 20 }}>{out.recommendations.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null}
          <p className="small muted" style={{ margin: 0 }}>Generated by AI from the recorded history. Check important conclusions against the timeline.</p>
        </div>
      ) : null}
    </section>
  );
}

/** Plain-language questions about the equipment ("Which units came back damaged this year?"). */
export function AskAi({ endpoint, extra = {}, enabled, examples }: { endpoint: string; extra?: object; enabled: boolean; examples: string[] }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<{ q: string; answer: string; basedOn: string[] }[]>([]);
  const [error, setError] = useState("");
  if (!enabled) return null;
  const ask = async (question: string) => {
    if (question.trim().length < 3) return;
    setBusy(true); setError("");
    try {
      const r = await api<{ answer: string; basedOn: string[] }>(endpoint, { body: { question, ...extra } });
      setAnswers((a) => [{ q: question, ...r }, ...a].slice(0, 5));
      setQ("");
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <section className="card ai-panel" aria-labelledby="ask-ai-title">
      <h2 id="ask-ai-title" style={{ marginTop: 0, fontSize: "1.125rem", display: "flex", gap: 8, alignItems: "center" }}><Icon name="lightbulb" /> Ask about your equipment</h2>
      <form onSubmit={(e) => { e.preventDefault(); void ask(q); }} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <label htmlFor="ask-ai-q" className="visually-hidden">Question</label>
        <input id="ask-ai-q" type="text" value={q} maxLength={500} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Which units are overdue?" style={{ flex: "1 1 260px" }} />
        <button className="btn btn-primary" disabled={busy || q.trim().length < 3}>{busy ? "Thinking…" : "Ask"}</button>
      </form>
      <div className="btn-row" style={{ marginTop: 8, gap: 6 }}>
        {examples.map((x) => <button key={x} type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => ask(x)}>{x}</button>)}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div aria-live="polite" style={{ display: "grid", gap: 12, marginTop: answers.length ? 12 : 0 }}>
        {answers.map((a, i) => (
          <div key={i} className="ai-answer">
            <div className="small muted">{a.q}</div>
            <p style={{ margin: "4px 0", whiteSpace: "pre-line" }}>{a.answer}</p>
            {a.basedOn.length ? <div className="small muted">Based on: {a.basedOn.join(", ")}</div> : null}
          </div>
        ))}
      </div>
    </section>
  );
}

export function AssignmentsTable({ items, admin }: { items: Assignment[]; admin?: boolean }) {
  const s = useSort();
  if (!items.length) return <p className="muted">Never assigned to a customer.</p>;
  return (
    <div className="table-wrap" role="region" aria-label="Assignments" tabIndex={0}>
      <table className="data">
        <thead><tr><SortTh s={s} k="ref">Assignment</SortTh><SortTh s={s} k="customer">Customer and location</SortTh><SortTh s={s} k="from">From</SortTh><SortTh s={s} k="expected">Expected back</SortTh><SortTh s={s} k="returned">Returned</SortTh><SortTh s={s} k="days">Days</SortTh><SortTh s={s} k="condition">Condition on return</SortTh></tr></thead>
        <tbody>
          {sortRows(items, s.sort, { ref: (a) => a.reference, customer: (a) => a.contact.name, from: (a) => a.assignedAt, expected: (a) => a.expectedReturnAt, returned: (a) => a.returnedAt, days: (a) => a.days, condition: (a) => a.returnCondition }).map((a) => (
            <tr key={a.id}>
              <td className="mono">{a.reference}</td>
              <td>
                {a.contact.name}<div className="small muted">{[a.contact.street, [a.contact.postalCode, a.contact.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "No address"}</div>{a.contact.email || a.contact.phone ? <div className="small muted">{[a.contact.email, a.contact.phone].filter(Boolean).join(" · ")}</div> : null}
              </td>
              <td className="small">{fmtDay(a.assignedAt)}</td>
              <td className="small">{fmtDay(a.expectedReturnAt)}{a.overdue ? <> <span className="badge badge-danger">overdue</span></> : null}</td>
              <td className="small">{a.returnedAt ? fmtDay(a.returnedAt) : <span className="badge badge-info">with customer</span>}</td>
              <td>{a.days}</td>
              <td>{a.returnCondition ? <ConditionBadge condition={a.returnCondition} /> : "—"}{admin && a.returnNotes ? <div className="small muted">{a.returnNotes}</div> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
