"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Checkbox, Dialog, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { eur, PRIORITY_TONE, SERVICE_ACTION, SERVICE_STATUS_LABEL, SERVICE_STATUS_TONE, SERVICE_TYPE_LABEL } from "@/components/admin/service-labels";
import { MNT_LABEL, TONE } from "@/components/admin/device-labels";
import { Icon } from "@/components/Icon";
import { useCan } from "@/components/admin/AdminShell";
import { NewQuotationDialog } from "@/components/admin/NewQuotationDialog";

interface Check { item: string; done: boolean; note: string }
interface Part { name: string; quantity: number; partNumber: string }
interface Cost { description: string; amountCents: number }
interface Detail {
  id: string; reference: string; type: string; status: string; priority: string; createdAt: string; respondedAt: string | null; resolvedAt: string | null;
  issueDescription: string; manufacturerName: string | null; modelName: string | null; serialNumber: string | null; preferredDate: string | null;
  serviceLocation: Record<string, string> | null; workPerformed: string | null; partsRequired: Part[] | null; checklist: Check[] | null; costs: Cost[] | null;
  nextMaintenanceAt: string | null; requiresReplacement: boolean; qualityApprovedAt: string | null; locale: string; deviceId: string | null;
  customer: { id: string; name: string; email: string; phone: string | null; userId: string | null };
  device: { id: string; reference: string | null; manufacturerName: string; modelName: string; serialNumber: string; maintenanceStatus: string; nextMaintenanceAt: string | null; maintenanceIntervalMonths: number | null; organization: { id: string; name: string } | null } | null;
  statusHistory: { id: string; fromStatus: string | null; toStatus: string; note: string | null; isInternal: boolean; actor: string; createdAt: string }[];
  assignments: { id: string; technicianId: string; name: string; phone: string | null; assignedAt: string; unassignedAt: string | null }[];
  appointments: { id: string; startsAt: string; endsAt: string; status: string; notes: string | null }[];
  technicians: { id: string; name: string; region: string | null }[];
  reservations: { id: string; serialNumber: string; product: string; startsAt: string; endsAt: string; releasedAt: string | null }[];
  next: string[]; workflow: string; can: { edit: boolean; assign: boolean; approve: boolean };
}

const DEFAULT_CHECKLIST: Record<string, string[]> = {
  MAINTENANCE: ["Visual inspection housing and cables", "Filters cleaned or replaced", "Oxygen concentration measured", "Flow rate checked", "Alarms tested", "Operating hours recorded", "Safety test (NEN 3140)"],
  INSPECTION: ["Visual inspection", "Oxygen concentration measured", "Alarms tested", "Safety test (NEN 3140)"],
  REPAIR: ["Fault reproduced", "Cause identified", "Parts replaced", "Function test after repair", "Safety test (NEN 3140)"],
  BREAKDOWN: ["Patient oxygen supply secured", "Fault identified", "Device repaired or replaced", "Function test"],
  INSTALLATION: ["Device installed", "Customer instructed", "Function test", "Documentation handed over"],
};
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

export default function ServiceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [work, setWork] = useState<{ priority: string; issueDescription: string; preferredDate: string; workPerformed: string; nextMaintenanceAt: string; checklist: Check[]; parts: Part[]; costs: Cost[] } | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [notify, setNotify] = useState(true);
  const [replacement, setReplacement] = useState<{ units: { id: string; serialNumber: string; product: string; warehouse: string | null; sameModel: boolean }[]; unitId: string; until: string }>({ units: [], unitId: "", until: "" });
  const [appt, setAppt] = useState<{ open: boolean; start: string; duration: string; notes: string; notify: boolean }>({ open: false, start: "", duration: "120", notes: "", notify: true });
  const [message, setMessage] = useState({ text: "", notify: false });
  const [quoting, setQuoting] = useState(false);
  const can = useCan();

  const load = useCallback(async () => {
    const r = await api<Detail>(`/admin/service-requests/${id}`);
    setD(r);
    setWork({
      priority: r.priority, issueDescription: r.issueDescription, preferredDate: r.preferredDate?.slice(0, 10) ?? "", workPerformed: r.workPerformed ?? "",
      nextMaintenanceAt: r.nextMaintenanceAt?.slice(0, 10) ?? "",
      checklist: r.checklist?.length ? r.checklist : (DEFAULT_CHECKLIST[r.type] ?? []).map((item) => ({ item, done: false, note: "" })),
      parts: r.partsRequired ?? [], costs: r.costs ?? [],
    });
  }, [id]);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, [load]);
  if (!d || !work) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={10} />;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setError("");
    try { await fn(); toast(ok); await load(); return true; } catch (e) { setError(errorText(e)); toast(errorText(e), true); return false; }
  };
  const loc = d.serviceLocation ?? {};
  const active = d.assignments.filter((a) => !a.unassignedAt);
  const openAppts = d.appointments.filter((a) => a.status === "PLANNED" || a.status === "CONFIRMED");
  const saveWork = () => run(() => api(`/admin/service-requests/${id}`, { method: "PUT", body: {
    priority: work.priority, issueDescription: work.issueDescription, preferredDate: work.preferredDate, workPerformed: work.workPerformed, nextMaintenanceAt: work.nextMaintenanceAt,
    checklist: work.checklist.filter((c) => c.item.trim()), partsRequired: work.parts.filter((p) => p.name.trim()), costs: work.costs.filter((c) => c.description.trim()),
    requiresReplacement: d.requiresReplacement, deviceId: d.deviceId,
  } }), "Saved");
  const openAction = async (to: string) => {
    setNote(""); setNotify(["SCHEDULED", "COMPLETED", "RESOLVED", "DISPATCHED", "CANCELLED", "CUSTOMER_APPROVAL"].includes(to)); setAction(to);
    if (to === "REPLACEMENT_ALLOCATED") {
      const r = await api(`/admin/service-requests/${id}/replacement-units`);
      setReplacement({ units: r.items, unitId: r.items[0]?.id ?? "", until: new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10) });
    }
  };
  const done = d.checklist?.filter((c) => c.done).length ?? 0;
  const total = (d.costs ?? []).reduce((s, c) => s + c.amountCents, 0);

  return (
    <>
      <div className="page-header">
        <div>
          <p className="small"><a href="/admin/service">← Service queue</a></p>
          <h1><span className="mono">{d.reference}</span> · {SERVICE_TYPE_LABEL[d.type]}</h1>
          <p>Received {fmtDate(d.createdAt)}{d.respondedAt ? ` · first response ${fmtDate(d.respondedAt)}` : " · no response yet"}{d.resolvedAt ? ` · resolved ${fmtDate(d.resolvedAt)}` : ""}</p>
        </div>
        <div className="btn-row">
          {d.priority !== "NORMAL" ? <span className={`badge badge-${PRIORITY_TONE[d.priority]}`}>{d.priority.toLowerCase()}</span> : null}
          <span className={`badge badge-${SERVICE_STATUS_TONE[d.status] ?? "neutral"}`} style={{ fontSize: ".9375rem" }}>{SERVICE_STATUS_LABEL[d.status] ?? d.status}</span>
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {d.type === "BREAKDOWN" && !["RESOLVED", "CLOSED", "CANCELLED"].includes(d.status) ? <Alert tone="danger"><strong>Breakdown.</strong> Call the customer first to check that the oxygen supply is safe{loc.phone ? <>: <a href={`tel:${loc.phone}`}>{loc.phone}</a></> : null}.</Alert> : null}

      <div className="split">
        <div>
          <section className="card">
            <h2>Problem</h2>
            <p style={{ whiteSpace: "pre-wrap" }}>{d.issueDescription}</p>
            <div className="grid grid-2">
              <div>
                <h3>Device</h3>
                {d.device ? (
                  <p className="small"><a href={`/admin/devices/${d.device.id}`}><strong>{d.device.manufacturerName} {d.device.modelName}</strong></a><br />SN <span className="mono">{d.device.serialNumber}</span> · {d.device.reference}<br />
                    <span className={`badge badge-${TONE[d.device.maintenanceStatus]}`}>{MNT_LABEL[d.device.maintenanceStatus]}</span> · next maintenance {day(d.device.nextMaintenanceAt)}</p>
                ) : <p className="small">{[d.manufacturerName, d.modelName].filter(Boolean).join(" ") || "Not specified"}{d.serialNumber ? <><br />SN <span className="mono">{d.serialNumber}</span></> : null}<br /><span className="muted">Not a registered device.</span></p>}
              </div>
              <div>
                <h3>Location</h3>
                <p className="small">{loc.name}{loc.organization ? <><br />{loc.organization}</> : null}<br />{loc.street}<br />{loc.postalCode} {loc.city}
                  {loc.street ? <><br /><a href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(`${loc.street}, ${loc.postalCode} ${loc.city}`)}`} target="_blank" rel="noopener noreferrer">Open in map ↗</a></> : null}</p>
                {d.preferredDate ? <p className="small">Preferred date: <strong>{day(d.preferredDate)}</strong></p> : null}
              </div>
            </div>
          </section>

          <section className="card">
            <div className="card-head"><h2>Work report</h2>{d.checklist?.length ? <span className="small muted">{done}/{d.checklist.length} checks · {eur(total)}</span> : null}</div>
            <fieldset disabled={!d.can.edit} style={{ border: 0, padding: 0, margin: 0 }}>
              <h3>Checklist</h3>
              {work.checklist.map((c, i) => (
                <div key={i} className="grid" style={{ gridTemplateColumns: "auto 1fr 1fr auto", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <input type="checkbox" aria-label={`Done: ${c.item}`} checked={c.done} onChange={(e) => setWork({ ...work, checklist: work.checklist.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)) })} style={{ width: 18, height: 18 }} />
                  <input type="text" aria-label="Check" value={c.item} onChange={(e) => setWork({ ...work, checklist: work.checklist.map((x, j) => (j === i ? { ...x, item: e.target.value } : x)) })} />
                  <input type="text" aria-label="Result or note" placeholder="Result / note" value={c.note} onChange={(e) => setWork({ ...work, checklist: work.checklist.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)) })} />
                  <button type="button" className="btn btn-ghost btn-icon" aria-label={`Remove ${c.item}`} onClick={() => setWork({ ...work, checklist: work.checklist.filter((_, j) => j !== i) })}><Icon name="close" /></button>
                </div>
              ))}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setWork({ ...work, checklist: [...work.checklist, { item: "", done: false, note: "" }] })}><Icon name="plus" />Add check</button>

              <h3 style={{ marginTop: 20 }}>Parts used</h3>
              {work.parts.map((p, i) => (
                <div key={i} className="grid" style={{ gridTemplateColumns: "2fr 1fr 80px auto", gap: 8, marginBottom: 6 }}>
                  <input type="text" aria-label="Part" placeholder="Part" value={p.name} onChange={(e) => setWork({ ...work, parts: work.parts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                  <input type="text" aria-label="Part number" placeholder="Part number" value={p.partNumber} onChange={(e) => setWork({ ...work, parts: work.parts.map((x, j) => (j === i ? { ...x, partNumber: e.target.value } : x)) })} />
                  <input type="number" aria-label="Quantity" min={1} value={p.quantity} onChange={(e) => setWork({ ...work, parts: work.parts.map((x, j) => (j === i ? { ...x, quantity: Math.max(1, Number(e.target.value)) } : x)) })} />
                  <button type="button" className="btn btn-ghost btn-icon" aria-label="Remove part" onClick={() => setWork({ ...work, parts: work.parts.filter((_, j) => j !== i) })}><Icon name="close" /></button>
                </div>
              ))}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setWork({ ...work, parts: [...work.parts, { name: "", quantity: 1, partNumber: "" }] })}><Icon name="plus" />Add part</button>

              <h3 style={{ marginTop: 20 }}>Costs (excl. VAT)</h3>
              {work.costs.map((c, i) => (
                <div key={i} className="grid" style={{ gridTemplateColumns: "2fr 140px auto", gap: 8, marginBottom: 6 }}>
                  <input type="text" aria-label="Cost description" placeholder="Description" value={c.description} onChange={(e) => setWork({ ...work, costs: work.costs.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)) })} />
                  <input type="number" aria-label="Amount in euros" step="0.01" min={0} value={(c.amountCents / 100).toString()} onChange={(e) => setWork({ ...work, costs: work.costs.map((x, j) => (j === i ? { ...x, amountCents: Math.round(Number(e.target.value) * 100) } : x)) })} />
                  <button type="button" className="btn btn-ghost btn-icon" aria-label="Remove cost" onClick={() => setWork({ ...work, costs: work.costs.filter((_, j) => j !== i) })}><Icon name="close" /></button>
                </div>
              ))}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setWork({ ...work, costs: [...work.costs, { description: "", amountCents: 0 }] })}><Icon name="plus" />Add cost line</button>

              <div style={{ marginTop: 20 }}>
                <TextField label="Work performed (shown to the customer when completed)" value={work.workPerformed} onChange={(workPerformed) => setWork({ ...work, workPerformed })} multiline rows={4} max={5000} />
              </div>
              <div className="grid grid-3" style={{ gap: "0 16px" }}>
                <SelectField label="Priority" value={work.priority} onChange={(priority) => setWork({ ...work, priority })} options={["LOW", "NORMAL", "HIGH", "URGENT"].map((p) => ({ value: p, label: p.toLowerCase() }))} />
                <div className="field"><label htmlFor="pd">Preferred date</label><input id="pd" type="date" value={work.preferredDate} onChange={(e) => setWork({ ...work, preferredDate: e.target.value })} /></div>
                {d.device && (d.type === "MAINTENANCE" || d.type === "INSPECTION") ? (
                  <div className="field"><label htmlFor="nm">Next maintenance</label><input id="nm" type="date" value={work.nextMaintenanceAt} onChange={(e) => setWork({ ...work, nextMaintenanceAt: e.target.value })} /><span className="hint">{d.device.maintenanceIntervalMonths ? `Empty: ${d.device.maintenanceIntervalMonths} months after completion` : "Set on completion"}</span></div>
                ) : null}
              </div>
              <TextField label="Problem description" value={work.issueDescription} onChange={(issueDescription) => setWork({ ...work, issueDescription })} multiline rows={2} />
              {d.can.edit ? <button className="btn btn-primary" onClick={saveWork}>Save work report</button> : null}
            </fieldset>
          </section>

          <section className="card">
            <h2>History &amp; messages</h2>
            {d.can.edit ? (
              <div style={{ marginBottom: 16 }}>
                <TextField label="Add a note" value={message.text} onChange={(text) => setMessage({ ...message, text })} multiline rows={2} max={2000} />
                <div className="btn-row">
                  <Checkbox label={`Send to the customer (${d.customer.email})`} checked={message.notify} onChange={(n) => setMessage({ ...message, notify: n })} />
                  <button className="btn btn-secondary btn-sm" disabled={!message.text.trim()} onClick={async () => { if (await run(() => api(`/admin/service-requests/${id}/notes`, { body: { note: message.text, notifyCustomer: message.notify } }), message.notify ? "Sent to the customer" : "Note added")) setMessage({ text: "", notify: false }); }}>Add</button>
                </div>
              </div>
            ) : null}
            <ol style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {d.statusHistory.map((h) => (
                <li key={h.id} style={{ borderLeft: `3px solid ${h.isInternal ? "var(--color-border-strong)" : "var(--color-primary)"}`, padding: "4px 0 12px 14px", marginBottom: 8 }}>
                  <div>{h.fromStatus !== h.toStatus ? <><strong>{SERVICE_STATUS_LABEL[h.toStatus] ?? h.toStatus}</strong>{h.fromStatus ? <span className="muted small"> (from {SERVICE_STATUS_LABEL[h.fromStatus] ?? h.fromStatus})</span> : null}</> : <strong>Note</strong>}
                    {!h.isInternal ? <span className="badge badge-info" style={{ marginLeft: 8 }}>customer sees this</span> : null}</div>
                  <div className="small muted">{h.actor} · {fmtDate(h.createdAt)}</div>
                  {h.note ? <div style={{ whiteSpace: "pre-wrap" }}>{h.note}</div> : null}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside>
          {d.next.length ? (
            <section className="card">
              <h2>Next step</h2>
              <div style={{ display: "grid", gap: 8 }}>
                {d.next.map((s) => (
                  <button key={s} className={`btn ${["COMPLETED", "RESOLVED", "CLOSED"].includes(s) ? "btn-success" : ["CANCELLED", "ESCALATED"].includes(s) ? "btn-danger" : "btn-secondary"}`} onClick={() => void openAction(s)}>{SERVICE_ACTION[s] ?? s}</button>
                ))}
              </div>
            </section>
          ) : null}

          {can("quotations.create") && !["COMPLETED", "CLOSED", "CANCELLED", "RESOLVED"].includes(d.status) ? (
            <section className="card">
              <h2>Quotation</h2>
              <p className="small muted">Prepare a price for the customer. The request moves to “Quotation” and, once sent, to “Customer approval”.</p>
              <div className="btn-row"><button className="btn btn-secondary btn-sm" onClick={() => setQuoting(true)}>Create quotation</button><a className="btn btn-ghost btn-sm" href={`/admin/quotations?q=${encodeURIComponent(d.customer.email)}`}>Customer’s quotations</a></div>
            </section>
          ) : null}
          <section className="card">
            <h2>Customer</h2>
            <p style={{ margin: 0 }}><a href={`/admin/customers/${d.customer.id}`}><strong>{d.customer.name}</strong></a>{d.device?.organization ? <><br /><a href={`/admin/organizations/${d.device.organization.id}`}>{d.device.organization.name}</a></> : null}</p>
            <p className="small">{loc.phone || d.customer.phone ? <><a href={`tel:${loc.phone || d.customer.phone}`}>{loc.phone || d.customer.phone}</a><br /></> : null}<a href={`mailto:${d.customer.email}?subject=${encodeURIComponent(d.reference)}`}>{d.customer.email}</a><br />
              <span className="muted">{d.locale.toUpperCase()} · {d.customer.userId ? "portal account" : "no portal account"}</span></p>
          </section>

          <section className="card">
            <div className="card-head"><h2>Technician</h2></div>
            {active.length ? (
              <ul style={{ listStyle: "none", padding: 0, margin: "0 0 12px" }}>
                {active.map((a) => (
                  <li key={a.id} className="btn-row" style={{ justifyContent: "space-between" }}>
                    <span><strong>{a.name}</strong>{a.phone ? <><br /><a className="small" href={`tel:${a.phone}`}>{a.phone}</a></> : null}</span>
                    {d.can.assign ? <button className="btn btn-ghost btn-sm" onClick={() => run(() => api(`/admin/service-requests/${id}/assign/${a.technicianId}`, { method: "DELETE" }), "Unassigned")}>Remove</button> : null}
                  </li>
                ))}
              </ul>
            ) : <p className="muted small">Nobody assigned yet.</p>}
            {d.can.assign ? (
              d.technicians.length ? (
                <select aria-label="Assign technician" value="" onChange={(e) => e.target.value && run(() => api(`/admin/service-requests/${id}/assign`, { body: { technicianId: e.target.value } }), "Technician assigned")}>
                  <option value="">Assign technician…</option>
                  {d.technicians.filter((t) => !active.some((a) => a.technicianId === t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}{t.region ? ` (${t.region})` : ""}</option>)}
                </select>
              ) : <p className="small"><a href="/admin/technicians">Set up technicians</a> first.</p>
            ) : null}
          </section>

          <section className="card">
            <div className="card-head"><h2>Appointment</h2>{d.can.edit && !["COMPLETED", "CLOSED", "CANCELLED", "RESOLVED"].includes(d.status) ? <button className="btn btn-secondary btn-sm" onClick={() => {
              const start = new Date(Date.now() + 86_400_000); start.setHours(9, 0, 0, 0);
              setAppt({ open: true, start: localInput(start), duration: "120", notes: "", notify: true });
            }}><Icon name="calendar" />{openAppts.length ? "Reschedule" : "Plan"}</button> : null}</div>
            {d.appointments.length === 0 ? <p className="muted small">No appointment yet.</p> : (
              <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {d.appointments.map((a) => (
                  <li key={a.id} style={{ marginBottom: 10, opacity: ["CANCELLED", "RESCHEDULED"].includes(a.status) ? 0.55 : 1 }}>
                    <strong>{fmtDate(a.startsAt)}</strong> – {new Date(a.endsAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                    <div className="small"><span className="badge badge-neutral">{a.status.toLowerCase()}</span>{a.notes ? ` ${a.notes}` : ""}</div>
                    {d.can.edit && (a.status === "PLANNED" || a.status === "CONFIRMED") ? (
                      <div className="btn-row" style={{ marginTop: 4 }}>
                        {a.status === "PLANNED" ? <button className="btn btn-ghost btn-sm" onClick={() => run(() => api(`/admin/service-requests/${id}/appointments/${a.id}`, { method: "PUT", body: { status: "CONFIRMED" } }), "Confirmed")}>Confirmed by customer</button> : null}
                        <button className="btn btn-ghost btn-sm" onClick={() => run(() => api(`/admin/service-requests/${id}/appointments/${a.id}`, { method: "PUT", body: { status: "DONE" } }), "Marked done")}>Done</button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {d.reservations.length ? (
            <section className="card">
              <h2>Replacement units</h2>
              <ul style={{ paddingLeft: 18, margin: 0 }}>{d.reservations.map((r) => <li key={r.id} className="small">{r.product} · SN <span className="mono">{r.serialNumber}</span> until {day(r.endsAt)}{r.releasedAt ? ` (returned ${day(r.releasedAt)})` : ""}</li>)}</ul>
            </section>
          ) : null}
        </aside>
      </div>

      <Dialog open={Boolean(action)} onClose={() => setAction(null)} title={action ? SERVICE_ACTION[action] ?? action : ""}
        footer={<><button className="btn btn-secondary" onClick={() => setAction(null)}>Cancel</button><button className="btn btn-primary" disabled={action === "REPLACEMENT_ALLOCATED" && !replacement.unitId} onClick={async () => {
          const body: Record<string, unknown> = { to: action, note, notifyCustomer: notify };
          if (action === "REPLACEMENT_ALLOCATED") Object.assign(body, { unitId: replacement.unitId, replacementUntil: replacement.until });
          if (await run(() => api(`/admin/service-requests/${id}/transition`, { body }), "Status updated")) setAction(null);
        }}>Confirm</button></>}>
        {action === "COMPLETED" || action === "RESOLVED" ? <p className="small">{d.device ? "The linked device is updated: maintenance status OK" + (d.type === "MAINTENANCE" || d.type === "INSPECTION" ? ", last maintenance today and the next date planned." : ".") : "No registered device is linked."}</p> : null}
        {action === "REPLACEMENT_ALLOCATED" ? (
          replacement.units.length ? (
            <>
              <SelectField label="Replacement unit" value={replacement.unitId} onChange={(unitId) => setReplacement({ ...replacement, unitId })} options={replacement.units.map((u) => ({ value: u.id, label: `${u.sameModel ? "★ " : ""}${u.product} · SN ${u.serialNumber}${u.warehouse ? ` · ${u.warehouse}` : ""}` }))} />
              <div className="field"><label htmlFor="ru">Needed until</label><input id="ru" type="date" value={replacement.until} onChange={(e) => setReplacement({ ...replacement, until: e.target.value })} /></div>
            </>
          ) : <Alert tone="warning">No available rental or spare units. Add stock under Inventory.</Alert>
        ) : null}
        <TextField label={["CANCELLED", "ESCALATED", "REOPENED"].includes(action ?? "") ? "Reason (required)" : "Note"} value={note} onChange={setNote} multiline rows={3} max={2000} />
        <Checkbox label={`Inform the customer by e-mail${d.customer.userId ? " and in the portal" : ""}`} checked={notify} onChange={setNotify} hint="The note is included in the message." />
      </Dialog>

      {quoting ? <NewQuotationDialog open onClose={() => setQuoting(false)} preset={{ customerId: d.customer.id, customerName: d.customer.name, sourceType: "SERVICE", sourceId: d.id }} /> : null}

      <Dialog open={appt.open} onClose={() => setAppt({ ...appt, open: false })} title={openAppts.length ? "Reschedule appointment" : "Plan appointment"}
        footer={<><button className="btn btn-secondary" onClick={() => setAppt({ ...appt, open: false })}>Cancel</button><button className="btn btn-primary" onClick={async () => {
          const start = new Date(appt.start);
          const ok = await run(() => api(`/admin/service-requests/${id}/appointments`, { body: { startsAt: start.toISOString(), endsAt: new Date(start.getTime() + Number(appt.duration) * 60_000).toISOString(), notes: appt.notes, notifyCustomer: appt.notify } }), "Appointment planned");
          if (ok) setAppt({ ...appt, open: false });
        }}>Save</button></>}>
        <div className="grid grid-2" style={{ gap: "0 16px" }}>
          <div className="field"><label htmlFor="as">Start</label><input id="as" type="datetime-local" value={appt.start} onChange={(e) => setAppt({ ...appt, start: e.target.value })} /></div>
          <SelectField label="Duration" value={appt.duration} onChange={(duration) => setAppt({ ...appt, duration })} options={[["60", "1 hour"], ["120", "2 hours"], ["180", "3 hours"], ["240", "Half day"], ["480", "Full day"]].map(([value, label]) => ({ value: value!, label: label! }))} />
        </div>
        <TextField label="Note for the customer" value={appt.notes} onChange={(notes) => setAppt({ ...appt, notes })} multiline rows={2} placeholder="e.g. please make sure the device is accessible" />
        <Checkbox label="Send the appointment to the customer" checked={appt.notify} onChange={(n) => setAppt({ ...appt, notify: n })} />
        {openAppts.length ? <p className="small muted">The current appointment will be marked as rescheduled.</p> : <p className="small muted">The request moves to “Scheduled” when the workflow allows it.</p>}
      </Dialog>
    </>
  );
}
