"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { country, EQUIPMENT_LABEL, HOLIDAY_ACTION, HOLIDAY_STATUS_LABEL, HOLIDAY_STATUS_TONE } from "@/components/admin/holiday-labels";
import { QUOTE_STATUS_LABEL } from "@/components/admin/quote-labels";
import { eur } from "@/components/admin/service-labels";
import { NewQuotationDialog } from "@/components/admin/NewQuotationDialog";
import { Icon } from "@/components/Icon";

interface H {
  id: string; reference: string; status: string; destinationCountry: string; destinationCity: string; destinationAddress: Record<string, string>; accommodationType: string | null;
  travelFrom: string; travelTo: string; arrivalTime: string | null; departureTime: string | null; isFlying: boolean; equipment: { items: { type: string; quantity: number; note: string }[]; flowRate: string };
  existingDevice: string | null; hcpConfirmed: boolean; notes: string | null; internalNotes: string | null; healthDataConsentAt: string | null; retentionUntil: string | null; createdAt: string; locale: string;
  customer: { id: string; name: string; email: string; phone: string | null; userId: string | null };
  coverage: { covered: boolean; leadTimeDays: number | null; partnerName: string | null };
  next: string[]; window: { startsAt: string; endsAt: string };
  schedules: { id: string; kind: string; plannedAt: string; doneAt: string | null; carrier: string | null; notes: string | null }[];
  documents: { id: string; kind: string; locale: string; createdAt: string }[];
  reservations: { id: string; serialNumber: string; product: string; startsAt: string; endsAt: string; releasedAt: string | null }[];
  quotations: { id: string; reference: string; status: string; totalCents: number }[];
  history: { id: string; fromStatus: string | null; toStatus: string; note: string | null; isInternal: boolean; actor: string; createdAt: string }[];
  can: { transition: boolean; edit: boolean };
}
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const DOC_LABEL: Record<string, string> = { CUSTOMS_DECLARATION: "Medical equipment declaration (customs / airline)", EQUIPMENT_ID: "Equipment identification", FIT_TO_FLY: "Fit to Fly", OTHER: "Other" };

export default function HolidayDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const [h, setH] = useState<H | null>(null);
  const [error, setError] = useState("");
  const [action, setAction] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(false);
  const [units, setUnits] = useState<{ id: string; serialNumber: string; product: string; warehouse: string | null }[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [sched, setSched] = useState<{ kind: string; at: string; carrier: string } | null>(null);
  const [notes, setNotes] = useState("");
  const [quoting, setQuoting] = useState(false);

  const load = useCallback(async () => { const r = await api<H>(`/admin/holiday/${id}`); setH(r); setNotes(r.internalNotes ?? ""); }, [id]);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, [load]);
  if (!h) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={10} />;
  const run = async (fn: () => Promise<unknown>, ok: string) => { setError(""); try { await fn(); toast(ok); await load(); return true; } catch (e) { setError(errorText(e)); toast(errorText(e), true); return false; } };
  const a = h.destinationAddress;
  const days = Math.ceil((new Date(h.travelFrom).getTime() - Date.now()) / 86_400_000);
  const open = async (to: string) => {
    setNote(""); setNotify(["AVAILABILITY_CONFIRMED", "EQUIPMENT_RESERVED", "DELIVERY_SCHEDULED", "DECLINED"].includes(to)); setChosen([]);
    if (to === "EQUIPMENT_RESERVED") setUnits((await api(`/admin/holiday/${id}/units`)).items);
    setAction(to);
  };

  return (
    <>
      <div className="page-header">
        <div>
          <p className="small"><a href="/admin/holiday">← Holiday oxygen</a></p>
          <h1><span className="mono">{h.reference}</span> · {h.destinationCity}, {country(h.destinationCountry)}</h1>
          <p><strong>{day(h.travelFrom)} – {day(h.travelTo)}</strong>{h.isFlying ? " · travelling by plane ✈︎" : ""} · {days >= 0 ? `departs in ${days} days` : "trip started"} · received {fmtDate(h.createdAt)}</p>
        </div>
        <span className={`badge badge-${HOLIDAY_STATUS_TONE[h.status]}`} style={{ fontSize: ".9375rem" }}>{HOLIDAY_STATUS_LABEL[h.status]}</span>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!h.coverage.covered ? <Alert tone="warning"><strong>Outside the standard delivery area.</strong> Confirm availability only after arranging delivery{h.coverage.partnerName ? ` (partner: ${h.coverage.partnerName})` : ""}, and record how in the note.</Alert> : null}
      {h.coverage.leadTimeDays && days >= 0 && days < h.coverage.leadTimeDays && !["COMPLETED", "CANCELLED", "DECLINED"].includes(h.status) ? <Alert tone="danger">Short notice: {days} days to departure (usual lead time {h.coverage.leadTimeDays} days).</Alert> : null}

      <div className="split">
        <div>
          <section className="card">
            <h2>Stay</h2>
            <table className="data"><tbody>
              <tr><th scope="row" style={{ width: 200 }}>Address</th><td>{a.accommodationName ? <><strong>{a.accommodationName}</strong><br /></> : null}{a.street}{a.postalCode ? `, ${a.postalCode}` : ""} {h.destinationCity}{a.region ? ` (${a.region})` : ""}, {country(h.destinationCountry)}{a.phone ? <><br /><a href={`tel:${a.phone}`}>{a.phone}</a></> : null}</td></tr>
              <tr><th scope="row">Accommodation</th><td>{(h.accommodationType ?? "").toLowerCase().replace("_", " ")}</td></tr>
              <tr><th scope="row">Arrival / leaving</th><td>{h.arrivalTime ?? "—"} / {h.departureTime ?? "—"}</td></tr>
            </tbody></table>
          </section>
          <section className="card">
            <h2>Equipment &amp; medical</h2>
            <p className="small muted">Health-related data, processed with explicit consent ({fmtDate(h.healthDataConsentAt)}). Kept until {h.retentionUntil ? new Date(h.retentionUntil).toLocaleDateString("en-GB") : "—"}. Access is logged.</p>
            <ul>{h.equipment.items.map((e, i) => <li key={i}>{e.quantity}× {EQUIPMENT_LABEL[e.type] ?? e.type}{e.note ? ` — ${e.note}` : ""}</li>)}</ul>
            <p>Prescribed flow: <strong>{h.equipment.flowRate || "—"}</strong> · current device: {h.existingDevice || "—"} · prescription confirmed by customer: {h.hcpConfirmed ? "yes" : "no"}</p>
            {h.notes ? <p style={{ whiteSpace: "pre-wrap" }}><strong>Customer notes:</strong> {h.notes}</p> : null}
          </section>
          <section className="card">
            <div className="card-head"><h2>Reserved equipment</h2><span className="small muted">Window {day(h.window.startsAt)} – {day(new Date(new Date(h.window.endsAt).getTime() - 86_400_000).toISOString())}</span></div>
            {h.reservations.length ? <ul>{h.reservations.map((r) => <li key={r.id}>{r.product} · SN <span className="mono">{r.serialNumber}</span>{r.releasedAt ? <span className="muted"> (released {fmtDate(r.releasedAt)})</span> : null}</li>)}</ul> : <p className="muted small">Nothing reserved yet.</p>}
            <h3>Travel documents</h3>
            <p className="small muted">Generated from the reserved units&apos; verified product and serial data. The customer can download them in the portal once equipment is reserved.</p>
            {h.documents.length ? <ul>{h.documents.map((d) => <li key={d.id}><a href={`/api/admin/holiday/${id}/documents/${d.id}`} target="_blank" rel="noopener">{DOC_LABEL[d.kind] ?? d.kind}</a> <span className="small muted">({d.locale.toUpperCase()}, {fmtDate(d.createdAt)})</span></li>)}</ul> : null}
            {can("holiday.edit") ? (
              <div className="btn-row">
                {(["CUSTOMS_DECLARATION", "EQUIPMENT_ID"] as const).flatMap((k) => (["en", "nl"] as const).map((l) => (
                  <button key={`${k}-${l}`} className="btn btn-secondary btn-sm" disabled={!h.reservations.some((r) => !r.releasedAt)} onClick={() => run(() => api(`/admin/holiday/${id}/documents`, { body: { kind: k, locale: l } }), "Document generated")}>{k === "CUSTOMS_DECLARATION" ? "Declaration" : "Equipment ID"} ({l.toUpperCase()})</button>
                )))}
              </div>
            ) : null}
          </section>
          <section className="card">
            <h2>History</h2>
            <ol style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {h.history.map((x) => (
                <li key={x.id} style={{ borderLeft: `3px solid ${x.isInternal ? "var(--color-border-strong)" : "var(--color-primary)"}`, padding: "4px 0 12px 14px", marginBottom: 8 }}>
                  <div><strong>{x.fromStatus === x.toStatus || !x.fromStatus && x.toStatus === "SUBMITTED" && x.note && x.isInternal ? "Note" : HOLIDAY_STATUS_LABEL[x.toStatus] ?? x.toStatus}</strong>{!x.isInternal ? <span className="badge badge-info" style={{ marginLeft: 8 }}>customer sees this</span> : null}</div>
                  <div className="small muted">{x.actor} · {fmtDate(x.createdAt)}</div>
                  {x.note ? <div style={{ whiteSpace: "pre-wrap" }}>{x.note}</div> : null}
                </li>
              ))}
            </ol>
          </section>
        </div>
        <aside>
          {h.next.length && h.can.transition ? (
            <section className="card">
              <h2>Next step</h2>
              <div style={{ display: "grid", gap: 8 }}>
                {h.next.map((s) => <button key={s} className={`btn ${["ACCEPTED", "DELIVERED", "COMPLETED"].includes(s) ? "btn-success" : ["DECLINED", "CANCELLED"].includes(s) ? "btn-danger" : "btn-secondary"}`} onClick={() => void open(s)}>{HOLIDAY_ACTION[s] ?? s}</button>)}
              </div>
            </section>
          ) : null}
          <section className="card">
            <h2>Traveller</h2>
            <p className="small"><a href={`/admin/customers/${h.customer.id}`}><strong>{h.customer.name}</strong></a><br /><a href={`mailto:${h.customer.email}?subject=${encodeURIComponent(h.reference)}`}>{h.customer.email}</a>{h.customer.phone ? <><br /><a href={`tel:${h.customer.phone}`}>{h.customer.phone}</a></> : null}<br /><span className="muted">{h.locale.toUpperCase()}</span></p>
          </section>
          <section className="card">
            <div className="card-head"><h2>Delivery &amp; collection</h2>{h.can.edit ? <button className="btn btn-secondary btn-sm" onClick={() => setSched({ kind: h.schedules.some((s) => s.kind === "DELIVERY") ? "COLLECTION" : "DELIVERY", at: "", carrier: "" })}><Icon name="calendar" />Plan</button> : null}</div>
            {h.schedules.length ? <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>{h.schedules.map((s) => <li key={s.id} className="small" style={{ marginBottom: 8 }}><strong>{s.kind === "DELIVERY" ? "Delivery" : "Collection"}</strong> {fmtDate(s.plannedAt)}{s.carrier ? ` · ${s.carrier}` : ""}{s.doneAt ? <span className="badge badge-success" style={{ marginLeft: 6 }}>done</span> : h.can.edit ? <button className="btn btn-ghost btn-sm" onClick={() => run(() => api(`/admin/holiday/${id}/schedules/${s.id}`, { method: "DELETE" }), "Removed")}>Remove</button> : null}</li>)}</ul> : <p className="muted small">Not planned yet.</p>}
          </section>
          <section className="card">
            <div className="card-head"><h2>Quotation</h2>{can("quotations.create") && ["AVAILABILITY_CONFIRMED", "REQUIREMENTS_REVIEW"].includes(h.status) ? <button className="btn btn-secondary btn-sm" onClick={() => setQuoting(true)}>Create</button> : null}</div>
            {h.quotations.length ? <ul style={{ paddingLeft: 18, margin: 0 }}>{h.quotations.map((q) => <li key={q.id} className="small"><a href={`/admin/quotations/${q.id}`} className="mono">{q.reference}</a> · {QUOTE_STATUS_LABEL[q.status]} · {eur(q.totalCents)}</li>)}</ul> : <p className="small muted">Sending a quotation moves the request to “Quotation”; acceptance to “Accepted”.</p>}
          </section>
          <section className="card">
            <h2>Internal notes</h2>
            <TextField label="Notes (staff only)" value={notes} onChange={setNotes} multiline rows={4} />
            {h.can.edit ? <button className="btn btn-secondary btn-sm" onClick={() => run(() => api(`/admin/holiday/${id}/notes`, { method: "PUT", body: { internalNotes: notes } }), "Saved")}>Save</button> : null}
          </section>
        </aside>
      </div>

      {quoting ? <NewQuotationDialog open onClose={() => setQuoting(false)} preset={{ customerId: h.customer.id, customerName: h.customer.name, sourceType: "HOLIDAY", sourceId: h.id }} /> : null}
      <Dialog open={Boolean(sched)} onClose={() => setSched(null)} title="Plan delivery or collection"
        footer={<><button className="btn btn-secondary" onClick={() => setSched(null)}>Cancel</button><button className="btn btn-primary" disabled={!sched?.at} onClick={async () => { if (await run(() => api(`/admin/holiday/${id}/schedules`, { body: { kind: sched!.kind, plannedAt: new Date(sched!.at).toISOString(), carrier: sched!.carrier } }), "Planned")) setSched(null); }}>Save</button></>}>
        {sched ? (
          <>
            <SelectField label="Kind" value={sched.kind} onChange={(kind) => setSched({ ...sched, kind })} options={[{ value: "DELIVERY", label: "Delivery" }, { value: "COLLECTION", label: "Collection" }]} />
            <div className="field"><label htmlFor="sa">Date and time</label><input id="sa" type="datetime-local" value={sched.at} onChange={(e) => setSched({ ...sched, at: e.target.value })} /></div>
            <TextField label="Carrier / driver" value={sched.carrier} onChange={(carrier) => setSched({ ...sched, carrier })} />
          </>
        ) : null}
      </Dialog>
      <Dialog open={Boolean(action)} onClose={() => setAction(null)} title={action ? HOLIDAY_ACTION[action] ?? action : ""}
        footer={<><button className="btn btn-secondary" onClick={() => setAction(null)}>Cancel</button><button className="btn btn-primary" disabled={(action === "EQUIPMENT_RESERVED" && !chosen.length) || (["DECLINED", "CANCELLED"].includes(action ?? "") && !note.trim()) || (action === "AVAILABILITY_CONFIRMED" && !h.coverage.covered && !note.trim())} onClick={async () => {
          if (await run(() => api(`/admin/holiday/${id}/transition`, { body: { to: action, note, notifyCustomer: notify, ...(action === "EQUIPMENT_RESERVED" ? { unitIds: chosen } : {}) } }), "Updated")) setAction(null);
        }}>Confirm</button></>}>
        {action === "EQUIPMENT_RESERVED" ? (
          units.length ? (
            <fieldset style={{ border: 0, padding: 0 }}>
              <legend className="small muted">Units free from {day(h.window.startsAt)} (delivery) to after collection:</legend>
              {units.map((u) => <Checkbox key={u.id} label={`${u.product} · SN ${u.serialNumber}${u.warehouse ? ` · ${u.warehouse}` : ""}`} checked={chosen.includes(u.id)} onChange={(c) => setChosen(c ? [...chosen, u.id] : chosen.filter((x) => x !== u.id))} />)}
            </fieldset>
          ) : <Alert tone="warning">No rental or loan units are free for the whole period.</Alert>
        ) : null}
        <TextField label={["DECLINED", "CANCELLED"].includes(action ?? "") || (action === "AVAILABILITY_CONFIRMED" && !h.coverage.covered) ? "Note (required)" : "Note"} value={note} onChange={setNote} multiline rows={3} placeholder={action === "AVAILABILITY_CONFIRMED" && !h.coverage.covered ? "How is delivery arranged? Partner, contact, conditions." : ""} />
        <Checkbox label="Inform the customer (e-mail and portal)" checked={notify} onChange={setNotify} hint="The note is included." />
      </Dialog>
    </>
  );
}
