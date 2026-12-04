"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Dialog, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { AiSummaryPanel, AssignmentsTable, ConditionBadge, FlagList, fmtDay, StatTiles, Timeline, type UnitHistory } from "@/components/units/UnitViews";

interface Customer { id: string; name: string; email: string; city: string; reference: string; openAssignments: number }
interface Movement { id: string; type: string; reference: string | null; createdAt: string }

const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

export default function UnitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const [h, setH] = useState<(UnitHistory & { movements?: Movement[] }) | null>(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<"" | "assign" | "return" | "date" | "note">("");
  const [busy, setBusy] = useState(false);
  const [dlgError, setDlgError] = useState("");
  // assign
  const [cq, setCq] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [expected, setExpected] = useState("");
  const [notes, setNotes] = useState("");
  // return
  const [condition, setCondition] = useState("AVAILABLE");
  const [returnedAt, setReturnedAt] = useState(today());
  const [note, setNote] = useState("");

  const load = useCallback(() => api<UnitHistory & { movements?: Movement[] }>(`/admin/assignments/units/${id}`).then(setH).catch((e) => setError(errorText(e))), [id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (dialog !== "assign") return;
    const t = setTimeout(() => api<{ items: Customer[] }>(`/admin/assignments/customers?q=${encodeURIComponent(cq)}`).then((r) => setCustomers(r.items)).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [cq, dialog]);

  const open = (d: typeof dialog) => { setDlgError(""); setDialog(d); };
  const submit = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true); setDlgError("");
    try { await fn(); toast(msg); setDialog(""); await load(); } catch (e) { setDlgError(errorText(e)); } finally { setBusy(false); }
  };

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!h) return <SkeletonRows rows={8} />;
  const cur = h.current;

  return (
    <>
      <nav className="small muted" aria-label="Breadcrumb" style={{ marginBottom: 8 }}>
        <a href="/admin/assignments">Assignments</a> › <a href={`/admin/assignments/products/${h.product.id}`}>{h.product.name}</a> › {h.unit.serialNumber}
      </nav>
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}><span className="mono">{h.unit.serialNumber}</span> <ConditionBadge condition={h.unit.condition} /></h1>
          <p>{h.product.name}{h.product.modelNumber ? ` (${h.product.modelNumber})` : ""} · {h.product.manufacturer} · {h.unit.purpose.toLowerCase()} · {h.unit.warehouse ?? "no warehouse"} · in stock since {fmtDay(h.unit.createdAt)}</p>
        </div>
        <div className="btn-row">
          {can("inventory.assign") && h.unit.condition === "AVAILABLE" ? <button className="btn btn-primary" onClick={() => { setCustomer(null); setCq(""); setExpected(""); setNotes(""); open("assign"); }}>Assign to customer</button> : null}
          {can("inventory.assign") && cur ? <button className="btn btn-primary" onClick={() => { setCondition("AVAILABLE"); setReturnedAt(today()); setNotes(""); open("return"); }}>Register return</button> : null}
          {can("inventory.assign") && cur ? <button className="btn btn-secondary" onClick={() => { setExpected(cur.expectedReturnAt?.slice(0, 10) ?? ""); open("date"); }}>Change return date</button> : null}
          {can("inventory.edit") ? <button className="btn btn-secondary" onClick={() => { setNote(""); open("note"); }}>Note to manufacturer</button> : null}
        </div>
      </div>

      {cur ? (
        <Alert tone={cur.overdue ? "warning" : "info"}>
          With <a href={`/admin/customers/${cur.customer.id}`}>{cur.customer.name}</a> ({cur.customer.reference}, {cur.customer.city || "no city"}) since {fmtDay(cur.assignedAt)} · {cur.days} day(s)
          {cur.expectedReturnAt ? <> · expected back {fmtDay(cur.expectedReturnAt)}{cur.overdue ? <strong> (overdue)</strong> : null}</> : " · no return date agreed"} · <span className="mono">{cur.reference}</span>
        </Alert>
      ) : h.unit.condition !== "AVAILABLE" ? <Alert tone="info">This unit is {h.unit.condition.toLowerCase().replace(/_/g, " ")}. Only available units can be assigned; change its condition on the Inventory page.</Alert> : null}

      <StatTiles h={h} />
      <FlagList flags={h.flags} />
      <div style={{ marginTop: 16 }}><AiSummaryPanel endpoint="/admin/assignments/insights" body={{ unitId: h.unit.id }} enabled={h.aiEnabled} /></div>

      <div className="split-2" style={{ marginTop: 16 }}>
        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Assignments</h2>
          <AssignmentsTable items={h.assignments} staff />
        </section>
        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Timeline</h2>
          <Timeline events={h.events} showNotified />
        </section>
      </div>

      {h.movements?.length ? (
        <details className="card" style={{ marginTop: 16 }}>
          <summary><strong>Stock movements ({h.movements.length})</strong></summary>
          <ol style={{ paddingLeft: 20 }}>{h.movements.map((m) => <li key={m.id}><strong>{m.type.toLowerCase().replace(/_/g, " ")}</strong> · {fmtDate(m.createdAt)}{m.reference ? ` · ${m.reference}` : ""}</li>)}</ol>
        </details>
      ) : null}

      <Dialog open={dialog === "assign"} onClose={() => setDialog("")} title={`Assign ${h.unit.serialNumber} to a customer`} wide footer={<>
        <button className="btn btn-secondary" onClick={() => setDialog("")}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || !customer} onClick={() => submit(() => api(`/admin/assignments/units/${id}/assign`, { body: { customerId: customer!.id, expectedReturnAt: expected || null, notes } }), "Unit assigned. The manufacturer is being notified.")}>Assign</button>
      </>}>
        {dlgError ? <Alert tone="danger">{dlgError}</Alert> : null}
        {customer ? (
          <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div><strong>{customer.name}</strong><div className="small muted">{customer.email} · {customer.city || "no city"}{customer.reference ? ` · ${customer.reference}` : ""}</div></div>
            <button className="btn btn-ghost btn-sm" onClick={() => setCustomer(null)}>Change</button>
          </div>
        ) : (
          <>
            <TextField label="Find customer" value={cq} onChange={setCq} placeholder="Name, e-mail, city or CUS-reference" />
            <ul style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 260, overflow: "auto", display: "grid", gap: 4 }}>
              {customers.map((c) => (
                <li key={c.id}>
                  <button type="button" className="btn btn-ghost" style={{ width: "100%", justifyContent: "space-between", textAlign: "left" }} onClick={() => setCustomer(c)}>
                    <span><strong>{c.name}</strong> <span className="small muted">{c.email} · {c.city || "—"}</span></span>
                    {c.openAssignments ? <span className="badge badge-info">{c.openAssignments} unit(s) now</span> : null}
                  </button>
                </li>
              ))}
              {!customers.length ? <li className="muted small">No customers found.</li> : null}
            </ul>
          </>
        )}
        <TextField label="Expected return date (optional)" type="date" value={expected} onChange={setExpected} hint="Leave empty for open-ended loans. Overdue returns are flagged." />
        <div className="btn-row" style={{ gap: 6, marginTop: -8, marginBottom: 12 }}>
          {[14, 30, 90].map((d) => <button key={d} type="button" className="btn btn-ghost btn-sm" onClick={() => setExpected(plusDays(d))}>+{d} days</button>)}
        </div>
        <TextField label="Internal notes (optional)" value={notes} onChange={setNotes} multiline rows={2} max={1000} hint="Only visible to staff. Never sent to the manufacturer." />
        <p className="small muted">The manufacturer receives an e-mail with the customer reference ({customer?.reference || "created on assignment"}) and city — never the name, address or contact details.</p>
      </Dialog>

      <Dialog open={dialog === "return"} onClose={() => setDialog("")} title={`Register return of ${h.unit.serialNumber}`} footer={<>
        <button className="btn btn-secondary" onClick={() => setDialog("")}>Cancel</button>
        <button className="btn btn-primary" disabled={busy} onClick={() => submit(() => api(`/admin/assignments/units/${id}/return`, { body: { condition, notes, returnedAt } }), "Return registered. The manufacturer is being notified.")}>Register return</button>
      </>}>
        {dlgError ? <Alert tone="danger">{dlgError}</Alert> : null}
        <SelectField label="Condition on return" value={condition} onChange={setCondition} options={[{ value: "AVAILABLE", label: "Good — available again" }, { value: "IN_MAINTENANCE", label: "Needs maintenance / inspection" }, { value: "DAMAGED", label: "Damaged" }]} />
        <TextField label="Return date" type="date" value={returnedAt} onChange={setReturnedAt} />
        <TextField label="Internal notes (optional)" value={notes} onChange={setNotes} multiline rows={2} max={1000} hint="Only visible to staff." />
      </Dialog>

      <Dialog open={dialog === "date"} onClose={() => setDialog("")} title="Change the expected return date" footer={<>
        <button className="btn btn-secondary" onClick={() => setDialog("")}>Cancel</button>
        <button className="btn btn-primary" disabled={busy} onClick={() => submit(() => api(`/admin/assignments/units/${id}/expected-return`, { method: "PUT", body: { expectedReturnAt: expected || null } }), "Return date updated")}>Save</button>
      </>}>
        {dlgError ? <Alert tone="danger">{dlgError}</Alert> : null}
        <TextField label="Expected return date" type="date" value={expected} onChange={setExpected} hint="Leave empty for open-ended." />
      </Dialog>

      <Dialog open={dialog === "note"} onClose={() => setDialog("")} title="Note to the manufacturer" footer={<>
        <button className="btn btn-secondary" onClick={() => setDialog("")}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || note.trim().length < 2} onClick={() => submit(() => api(`/admin/assignments/units/${id}/notes`, { body: { text: note } }), "Note sent to the manufacturer")}>Send</button>
      </>}>
        {dlgError ? <Alert tone="danger">{dlgError}</Alert> : null}
        <Alert tone="warning">The manufacturer sees this note in an e-mail and in their portal. Do not include customer names, addresses or health information.</Alert>
        <TextField label="Note" value={note} onChange={setNote} multiline rows={4} max={1000} />
      </Dialog>
    </>
  );
}
