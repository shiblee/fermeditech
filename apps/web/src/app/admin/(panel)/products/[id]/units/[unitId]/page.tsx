"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Dialog, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { AiSummaryPanel, AssignmentsTable, ConditionBadge, FlagList, fmtDay, StatTiles, Timeline, type UnitHistory } from "@/components/units/UnitViews";

interface Movement { id: string; type: string; reference: string | null; createdAt: string }

const today = () => new Date().toISOString().slice(0, 10);
/** A date n days after `from` (yyyy-mm-dd), or after today. */
const plusDays = (n: number, from?: string) => new Date((from ? Date.parse(`${from}T12:00:00Z`) : Date.now()) + n * 86_400_000).toISOString().slice(0, 10);

export default function UnitPage({ params }: { params: Promise<{ id: string; unitId: string }> }) {
  const { id: productId, unitId: id } = use(params);
  const can = useCan();
  const toast = useToast();
  const [h, setH] = useState<(UnitHistory & { movements?: Movement[] }) | null>(null);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState<"" | "assign" | "return" | "date" | "note">("");
  const [busy, setBusy] = useState(false);
  const [dlgError, setDlgError] = useState("");
  // assign
  const [contact, setContact] = useState({ name: "", email: "", phone: "", street: "", postalCode: "", city: "" });
  const [start, setStart] = useState("");
  const [expected, setExpected] = useState("");
  const [notes, setNotes] = useState("");
  // return
  const [condition, setCondition] = useState("AVAILABLE");
  const [returnedAt, setReturnedAt] = useState(today());
  const [note, setNote] = useState("");

  const load = useCallback(() => api<UnitHistory & { movements?: Movement[] }>(`/admin/assignments/units/${id}`).then(setH).catch((e) => setError(errorText(e))), [id]);
  useEffect(() => { void load(); }, [load]);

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
        <a href="/admin/products">Products</a> › <a href={`/admin/products/${productId}`}>{h.product.name}</a> › <a href={`/admin/products/${productId}/units`}>Units, assignments &amp; history</a> › {h.unit.serialNumber}
      </nav>
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}><span className="mono">{h.unit.serialNumber}</span> <ConditionBadge condition={h.unit.condition} /></h1>
          <p>{h.product.name}{h.product.modelNumber ? ` (${h.product.modelNumber})` : ""} · {h.product.manufacturer} · {h.unit.purpose.toLowerCase()} · in stock since {fmtDay(h.unit.createdAt)}</p>
        </div>
        <div className="btn-row">
          {can("inventory.assign") && h.unit.condition === "AVAILABLE" ? <button className="btn btn-primary" onClick={() => { setContact({ name: "", email: "", phone: "", street: "", postalCode: "", city: "" }); setStart(""); setExpected(""); setNotes(""); open("assign"); }}>Assign to customer</button> : null}
          {can("inventory.assign") && cur ? <button className="btn btn-primary" onClick={() => { setCondition("AVAILABLE"); setReturnedAt(today()); setNotes(""); open("return"); }}>Register return</button> : null}
          {can("inventory.assign") && cur ? <button className="btn btn-secondary" onClick={() => { setExpected(cur.expectedReturnAt?.slice(0, 10) ?? ""); open("date"); }}>Change return date</button> : null}
          {can("inventory.edit") ? <button className="btn btn-secondary" onClick={() => { setNote(""); open("note"); }}>Add note</button> : null}
        </div>
      </div>

      {cur ? (
        <Alert tone={cur.overdue ? "warning" : "info"}>
          With <strong>{cur.contact.name}</strong>{[cur.contact.street, [cur.contact.postalCode, cur.contact.city].filter(Boolean).join(" ")].filter(Boolean).length ? <> at {[cur.contact.street, [cur.contact.postalCode, cur.contact.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")}</> : null}{[cur.contact.email, cur.contact.phone].filter(Boolean).length ? ` (${[cur.contact.email, cur.contact.phone].filter(Boolean).join(", ")})` : ""} {Date.parse(cur.assignedAt) > Date.now() ? <>from {fmtDay(cur.assignedAt)} (not started yet)</> : <>since {fmtDay(cur.assignedAt)} · {cur.days} day(s)</>}
          {cur.expectedReturnAt ? <> · expected back {fmtDay(cur.expectedReturnAt)}{cur.overdue ? <strong> (overdue)</strong> : null}</> : " · no return date agreed"} · <span className="mono">{cur.reference}</span>
        </Alert>
      ) : h.unit.condition !== "AVAILABLE" ? <Alert tone="info">This unit is {h.unit.condition.toLowerCase().replace(/_/g, " ")}. Only available units can be assigned; change its condition with Update on the product's units page.</Alert> : null}

      <StatTiles h={h} />
      <FlagList flags={h.flags} />
      <div style={{ marginTop: 16 }}><AiSummaryPanel endpoint="/admin/assignments/insights" body={{ unitId: h.unit.id }} enabled={h.aiEnabled} /></div>

      <div className="split-2" style={{ marginTop: 16 }}>
        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Assignments</h2>
          <AssignmentsTable items={h.assignments} admin />
        </section>
        <section className="card">
          <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>Timeline</h2>
          <Timeline events={h.events} />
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
        <button className="btn btn-primary" disabled={busy || !contact.name.trim() || Boolean(start && expected && expected < start)} onClick={() => submit(() => api(`/admin/assignments/units/${id}/assign`, { body: { contact, startDate: start || null, expectedReturnAt: expected || null, notes } }), "Unit assigned")}>Assign</button>
      </>}>
        {dlgError ? <Alert tone="danger">{dlgError}</Alert> : null}
        <h3 style={{ marginTop: 0 }}>Who has the unit</h3>
        <div className="grid grid-2" style={{ gap: "0 16px" }}>
          <TextField label="Name" value={contact.name} onChange={(name) => setContact({ ...contact, name })} required />
          <TextField label="E-mail (optional)" type="email" value={contact.email} onChange={(email) => setContact({ ...contact, email })} />
          <TextField label="Phone (optional)" type="tel" value={contact.phone} onChange={(phone) => setContact({ ...contact, phone })} />
        </div>
        <h3>Location</h3>
        <TextField label="Street and number" value={contact.street} onChange={(street) => setContact({ ...contact, street })} />
        <div className="grid grid-2" style={{ gap: "0 16px" }}>
          <TextField label="Postal code" value={contact.postalCode} onChange={(postalCode) => setContact({ ...contact, postalCode })} />
          <TextField label="City" value={contact.city} onChange={(city) => setContact({ ...contact, city })} />
        </div>
        <p className="small muted" style={{ marginTop: -4 }}>The manufacturer and the AI helper only see the city; the name, contact details and street stay within Fermeditech.</p>
        <h3>Period</h3>
        <div className="grid grid-2" style={{ gap: "0 16px" }}>
          <TextField label="Start date (optional)" type="date" value={start} onChange={setStart} hint="Empty = today." />
          <div>
            <TextField label="Return date (optional)" type="date" value={expected} onChange={setExpected} hint="Empty = no return date agreed."
              error={start && expected && expected < start ? "The return date is before the start date." : undefined} />
            <div className="btn-row" style={{ gap: 6, marginTop: -8, marginBottom: 12 }}>
              {[14, 30, 90].map((d) => <button key={d} type="button" className="btn btn-ghost btn-sm" onClick={() => setExpected(plusDays(d, start || undefined))}>+{d} days</button>)}
            </div>
          </div>
        </div>
        <TextField label="Internal notes (optional)" value={notes} onChange={setNotes} multiline rows={2} max={1000} hint="Only visible to admins." />
      </Dialog>

      <Dialog open={dialog === "return"} onClose={() => setDialog("")} title={`Register return of ${h.unit.serialNumber}`} footer={<>
        <button className="btn btn-secondary" onClick={() => setDialog("")}>Cancel</button>
        <button className="btn btn-primary" disabled={busy} onClick={() => submit(() => api(`/admin/assignments/units/${id}/return`, { body: { condition, notes, returnedAt } }), "Return registered")}>Register return</button>
      </>}>
        {dlgError ? <Alert tone="danger">{dlgError}</Alert> : null}
        <SelectField label="Condition on return" value={condition} onChange={setCondition} options={[{ value: "AVAILABLE", label: "Good — available again" }, { value: "IN_MAINTENANCE", label: "Needs maintenance / inspection" }, { value: "DAMAGED", label: "Damaged" }]} />
        <TextField label="Return date" type="date" value={returnedAt} onChange={setReturnedAt} />
        <TextField label="Internal notes (optional)" value={notes} onChange={setNotes} multiline rows={2} max={1000} hint="Only visible to admins." />
      </Dialog>

      <Dialog open={dialog === "date"} onClose={() => setDialog("")} title="Change the expected return date" footer={<>
        <button className="btn btn-secondary" onClick={() => setDialog("")}>Cancel</button>
        <button className="btn btn-primary" disabled={busy} onClick={() => submit(() => api(`/admin/assignments/units/${id}/expected-return`, { method: "PUT", body: { expectedReturnAt: expected || null } }), "Return date updated")}>Save</button>
      </>}>
        {dlgError ? <Alert tone="danger">{dlgError}</Alert> : null}
        <TextField label="Expected return date" type="date" value={expected} onChange={setExpected} hint="Leave empty for open-ended." />
      </Dialog>

      <Dialog open={dialog === "note"} onClose={() => setDialog("")} title="Add a note" footer={<>
        <button className="btn btn-secondary" onClick={() => setDialog("")}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || note.trim().length < 2} onClick={() => submit(() => api(`/admin/assignments/units/${id}/notes`, { body: { text: note } }), "Note added")}>Add note</button>
      </>}>
        {dlgError ? <Alert tone="danger">{dlgError}</Alert> : null}
        <p className="small muted">The note is shown on this unit&apos;s timeline. Do not include health information.</p>
        <TextField label="Note" value={note} onChange={setNote} multiline rows={4} max={1000} />
      </Dialog>
    </>
  );
}
