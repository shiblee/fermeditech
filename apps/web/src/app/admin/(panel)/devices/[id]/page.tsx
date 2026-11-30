"use client";
import { use, useCallback, useEffect, useState } from "react";
import { WORKFLOWS } from "@fermeditech/shared";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Dialog, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { MNT_LABEL, OPS_LABEL, OWNERSHIP_LABEL, REG_LABEL, TONE } from "@/components/admin/device-labels";
import { Icon } from "@/components/Icon";

interface Detail {
  id: string; reference: string | null; manufacturerName: string; modelName: string; serialNumber: string; udi: string | null; assetReference: string | null;
  ownershipType: string; supplier: string | null; purchaseDate: string | null; installationDate: string | null; warrantyUntil: string | null;
  lastMaintenanceAt: string | null; nextMaintenanceAt: string | null; maintenanceIntervalMonths: number | null; condition: string | null; customerNotes: string | null;
  registrationStatus: string; operationalStatus: string; maintenanceStatus: string; qrUrl: string | null; qrIssuedAt: string | null; createdAt: string;
  productId: string | null; productName: string | null; locationId: string | null; departmentId: string | null; assignedTechnicianId: string | null;
  customer: { id: string; name: string; email: string; phone: string | null; userId: string | null };
  organization: { id: string; name: string; locations: { id: string; name: string; city: string }[]; departments: { id: string; name: string }[] } | null;
  statusHistory: { id: string; field: string; fromValue: string | null; toValue: string; note: string | null; actor: string; createdAt: string }[];
  ownershipHistory: { id: string; from: string | null; to: string | null; reason: string | null; actor: string; createdAt: string }[];
  schedules: { id: string; kind: string; dueAt: string; completedAt: string | null }[];
  technicians: { id: string; name: string; region: string | null }[];
}
const FIELD_LABEL: Record<string, Record<string, string>> = { registration: REG_LABEL, operational: OPS_LABEL, maintenance: MNT_LABEL };
const KIND_LABEL: Record<string, string> = { MAINTENANCE: "Maintenance", INSPECTION: "Inspection", WARRANTY_EXPIRY: "Warranty ends", DOCUMENT_EXPIRY: "Document expires" };
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const iso = (d: string | null) => (d ? d.slice(0, 10) : "");
const REG_ACTION: Record<string, string> = { VERIFICATION_PENDING: "Start verification", APPROVED: "Approve registration", CORRECTION_REQUESTED: "Request correction", REJECTED: "Reject" };
const OPS_ACTION: Record<string, string> = { ACTIVE: "Mark active", UNAVAILABLE: "Mark unavailable", RETIRED: "Retire", ARCHIVED: "Archive" };

function DateInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = label.replace(/\W/g, "");
  return <div className="field"><label htmlFor={id}>{label}</label><input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} /></div>;
}

export default function DeviceAdmin({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const can = useCan();
  const toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<Record<string, string> | null>(null);
  const [action, setAction] = useState<{ kind: "registration" | "operational"; to: string } | null>(null);
  const [note, setNote] = useState("");
  const [maint, setMaint] = useState<{ open: boolean; date: string; next: string; note: string }>({ open: false, date: new Date().toISOString().slice(0, 10), next: "", note: "" });
  const [transfer, setTransfer] = useState<{ open: boolean; q: string; results: { id: string; name: string; email: string; organizations: { id: string; name: string }[] }[]; customerId: string; organizationId: string; reason: string }>({ open: false, q: "", results: [], customerId: "", organizationId: "", reason: "" });
  const [label, setLabel] = useState<{ dataUrl: string } | null>(null);

  const load = useCallback(async () => {
    const r = await api<Detail>(`/admin/devices/${id}`);
    setD(r);
    if (r.qrUrl) api(`/admin/devices/${id}/label`).then(setLabel).catch(() => setLabel(null));
  }, [id]);
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, [load]);
  useEffect(() => {
    if (!transfer.open || transfer.q.length < 2) return;
    const h = setTimeout(() => api(`/admin/customers?q=${encodeURIComponent(transfer.q)}&pageSize=8`).then((r) => setTransfer((t) => ({ ...t, results: r.items }))), 250);
    return () => clearTimeout(h);
  }, [transfer.q, transfer.open]);

  if (!d) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows rows={10} />;

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setError("");
    try { await fn(); toast(ok); await load(); return true; } catch (e) { setError(errorText(e)); toast(errorText(e), true); return false; }
  };
  const regNext = (WORKFLOWS.deviceRegistration.transitions as Record<string, readonly string[]>)[d.registrationStatus] ?? [];
  const opsNext = d.registrationStatus === "APPROVED" ? (WORKFLOWS.deviceOperational.transitions as Record<string, readonly string[]>)[d.operationalStatus] ?? [] : [];
  const startEdit = () => setEdit({
    manufacturerName: d.manufacturerName, modelName: d.modelName, serialNumber: d.serialNumber, udi: d.udi ?? "", assetReference: d.assetReference ?? "",
    ownershipType: d.ownershipType, supplier: d.supplier ?? "", purchaseDate: iso(d.purchaseDate), installationDate: iso(d.installationDate), warrantyUntil: iso(d.warrantyUntil),
    lastMaintenanceAt: iso(d.lastMaintenanceAt), nextMaintenanceAt: iso(d.nextMaintenanceAt), maintenanceIntervalMonths: d.maintenanceIntervalMonths ? String(d.maintenanceIntervalMonths) : "",
    condition: d.condition ?? "", customerNotes: d.customerNotes ?? "", locationId: d.locationId ?? "", departmentId: d.departmentId ?? "", assignedTechnicianId: d.assignedTechnicianId ?? "",
  });
  const saveEdit = () => run(async () => {
    const e = edit!;
    await api(`/admin/devices/${id}`, { method: "PUT", body: {
      ...e, productId: d.productId, maintenanceIntervalMonths: e.maintenanceIntervalMonths ? Number(e.maintenanceIntervalMonths) : null,
      locationId: e.locationId || null, departmentId: e.departmentId || null, assignedTechnicianId: e.assignedTechnicianId || null,
    } });
    setEdit(null);
  }, "Device saved");
  const needsNote = action && (action.to === "CORRECTION_REQUESTED" || action.to === "REJECTED");

  return (
    <>
      <div className="page-header">
        <div>
          <p className="small"><a href="/admin/devices">← All devices</a></p>
          <h1>{d.manufacturerName} {d.modelName}</h1>
          <p><span className="mono">SN {d.serialNumber}</span> · <span className="mono">{d.reference}</span> · received {fmtDate(d.createdAt)}</p>
        </div>
        <div className="btn-row">
          <span className={`badge badge-${TONE[d.registrationStatus]}`}>{REG_LABEL[d.registrationStatus]}</span>
          <span className={`badge badge-${TONE[d.operationalStatus]}`}>{OPS_LABEL[d.operationalStatus]}</span>
          {d.registrationStatus === "APPROVED" ? <span className={`badge badge-${TONE[d.maintenanceStatus]}`}>{MNT_LABEL[d.maintenanceStatus]}</span> : null}
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {d.registrationStatus === "SUBMITTED" || d.registrationStatus === "VERIFICATION_PENDING" ? (
        <Alert tone="info">Check the details against the type plate photo or invoice (if supplied) and the manufacturer data before approving. Approval issues the QR code and starts reminders.</Alert>
      ) : null}

      <div className="split">
        <div>
          <section className="card">
            <div className="card-head"><h2>Device details</h2>{can("devices.edit") && !edit ? <button className="btn btn-secondary btn-sm" onClick={startEdit}><Icon name="edit" />Edit</button> : null}</div>
            {edit ? (
              <>
                <div className="grid grid-2" style={{ gap: "0 20px" }}>
                  <TextField label="Manufacturer" value={edit.manufacturerName!} onChange={(v) => setEdit({ ...edit, manufacturerName: v })} required />
                  <TextField label="Model" value={edit.modelName!} onChange={(v) => setEdit({ ...edit, modelName: v })} required />
                  <TextField label="Serial number" value={edit.serialNumber!} onChange={(v) => setEdit({ ...edit, serialNumber: v })} required />
                  <TextField label="UDI" value={edit.udi!} onChange={(v) => setEdit({ ...edit, udi: v })} />
                  <TextField label="Customer asset number" value={edit.assetReference!} onChange={(v) => setEdit({ ...edit, assetReference: v })} />
                  <SelectField label="Ownership" value={edit.ownershipType!} onChange={(v) => setEdit({ ...edit, ownershipType: v })} options={Object.entries(OWNERSHIP_LABEL).map(([value, label]) => ({ value, label }))} />
                  <TextField label="Supplier" value={edit.supplier!} onChange={(v) => setEdit({ ...edit, supplier: v })} />
                  <TextField label="Condition" value={edit.condition!} onChange={(v) => setEdit({ ...edit, condition: v })} />
                  <DateInput label="Purchase date" value={edit.purchaseDate!} onChange={(v) => setEdit({ ...edit, purchaseDate: v })} />
                  <DateInput label="Installation date" value={edit.installationDate!} onChange={(v) => setEdit({ ...edit, installationDate: v })} />
                  <DateInput label="Warranty until" value={edit.warrantyUntil!} onChange={(v) => setEdit({ ...edit, warrantyUntil: v })} />
                  <DateInput label="Last maintenance" value={edit.lastMaintenanceAt!} onChange={(v) => setEdit({ ...edit, lastMaintenanceAt: v })} />
                  <DateInput label="Next maintenance" value={edit.nextMaintenanceAt!} onChange={(v) => setEdit({ ...edit, nextMaintenanceAt: v })} />
                  <TextField label="Maintenance interval (months)" type="number" value={edit.maintenanceIntervalMonths!} onChange={(v) => setEdit({ ...edit, maintenanceIntervalMonths: v })} hint="Used to plan the next date when maintenance is recorded" />
                  {d.organization ? (
                    <>
                      <SelectField label="Location" value={edit.locationId!} onChange={(v) => setEdit({ ...edit, locationId: v })} options={[{ value: "", label: "—" }, ...d.organization.locations.map((l) => ({ value: l.id, label: `${l.name}, ${l.city}` }))]} />
                      <SelectField label="Department" value={edit.departmentId!} onChange={(v) => setEdit({ ...edit, departmentId: v })} options={[{ value: "", label: "—" }, ...d.organization.departments.map((x) => ({ value: x.id, label: x.name }))]} />
                    </>
                  ) : null}
                  <SelectField label="Assigned technician" value={edit.assignedTechnicianId!} onChange={(v) => setEdit({ ...edit, assignedTechnicianId: v })} options={[{ value: "", label: d.technicians.length ? "Unassigned" : "No technicians set up yet" }, ...d.technicians.map((t) => ({ value: t.id, label: `${t.name}${t.region ? ` (${t.region})` : ""}` }))]} />
                </div>
                <TextField label="Customer notes" value={edit.customerNotes!} onChange={(v) => setEdit({ ...edit, customerNotes: v })} multiline />
                <div className="btn-row"><button className="btn btn-primary" onClick={saveEdit}>Save</button><button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button></div>
              </>
            ) : (
              <table className="data">
                <tbody>
                  {([
                    ["Catalogue product", d.productName ? <a href={`/admin/products/${d.productId}`}>{d.productName}</a> : "Not linked"],
                    ["UDI", d.udi], ["Customer asset number", d.assetReference], ["Ownership", OWNERSHIP_LABEL[d.ownershipType]], ["Supplier", d.supplier],
                    ["Purchase date", day(d.purchaseDate)], ["Installation date", day(d.installationDate)], ["Warranty until", day(d.warrantyUntil)],
                    ["Last maintenance", day(d.lastMaintenanceAt)], ["Next maintenance", day(d.nextMaintenanceAt)],
                    ["Interval", d.maintenanceIntervalMonths ? `${d.maintenanceIntervalMonths} months` : "—"], ["Condition", d.condition],
                    ["Technician", d.technicians.find((t) => t.id === d.assignedTechnicianId)?.name ?? "—"],
                    ["Customer notes", d.customerNotes ? <span style={{ whiteSpace: "pre-wrap" }}>{d.customerNotes}</span> : null],
                  ] as [string, React.ReactNode][]).map(([k, v]) => <tr key={k}><th scope="row" style={{ width: 220 }}>{k}</th><td>{v || <span className="muted">—</span>}</td></tr>)}
                </tbody>
              </table>
            )}
          </section>

          <section className="card">
            <h2>History</h2>
            <p className="small muted">Notes on registration decisions are visible to the customer.</p>
            <ol style={{ listStyle: "none", padding: 0, margin: 0 }}>
              {d.statusHistory.map((h) => (
                <li key={h.id} style={{ borderLeft: "3px solid var(--color-border-strong)", padding: "4px 0 12px 14px", marginBottom: 8 }}>
                  <div><strong style={{ textTransform: "capitalize" }}>{h.field}</strong>: {h.fromValue ? `${FIELD_LABEL[h.field]?.[h.fromValue] ?? h.fromValue} → ` : ""}{FIELD_LABEL[h.field]?.[h.toValue] ?? h.toValue}</div>
                  <div className="small muted">{h.actor} · {fmtDate(h.createdAt)}</div>
                  {h.note ? <div style={{ whiteSpace: "pre-wrap" }}>{h.note}</div> : null}
                </li>
              ))}
            </ol>
            {d.ownershipHistory.length ? (
              <>
                <h3>Ownership</h3>
                <ul>{d.ownershipHistory.map((o) => <li key={o.id} className="small">{fmtDate(o.createdAt)}: {o.from ?? "?"} → {o.to ?? "?"} ({o.reason}) · {o.actor}</li>)}</ul>
              </>
            ) : null}
          </section>
        </div>

        <aside>
          <section className="card">
            <h2>Customer</h2>
            <p style={{ margin: 0 }}>{d.organization ? <><a href={`/admin/organizations/${d.organization.id}`}><strong>{d.organization.name}</strong></a><br /></> : null}
              <a href={`/admin/customers/${d.customer.id}`}>{d.customer.name}</a></p>
            <p className="small"><a href={`mailto:${d.customer.email}?subject=${encodeURIComponent(`${d.reference ?? ""} ${d.manufacturerName} ${d.modelName}`)}`}>{d.customer.email}</a>{d.customer.phone ? <><br /><a href={`tel:${d.customer.phone}`}>{d.customer.phone}</a></> : null}</p>
            {!d.customer.userId ? <p className="small muted">No portal account: the customer gets no e-mails or notifications.</p> : null}
            {can("devices.manage") ? <button className="btn btn-secondary btn-sm" onClick={() => setTransfer({ ...transfer, open: true })}>Transfer ownership</button> : null}
          </section>

          {regNext.length ? (
            <section className="card">
              <h2>Registration</h2>
              <div style={{ display: "grid", gap: 8 }}>
                {regNext.filter((s) => can(`device_registrations.${s === "APPROVED" || s === "REJECTED" ? "approve" : "transition"}`)).map((s) => (
                  <button key={s} className={`btn ${s === "APPROVED" ? "btn-success" : s === "REJECTED" ? "btn-danger" : "btn-secondary"}`} onClick={() => { setNote(""); setAction({ kind: "registration", to: s }); }}>{REG_ACTION[s] ?? s}</button>
                ))}
              </div>
            </section>
          ) : null}

          {d.registrationStatus === "APPROVED" && can("devices.transition") ? (
            <section className="card">
              <h2>Maintenance</h2>
              <p className="small">Status: <span className={`badge badge-${TONE[d.maintenanceStatus]}`}>{MNT_LABEL[d.maintenanceStatus]}</span></p>
              <div style={{ display: "grid", gap: 8 }}>
                <button className="btn btn-success" onClick={() => setMaint({ ...maint, open: true, next: "" })}>Record completed maintenance</button>
                {d.maintenanceStatus !== "UNDER_MAINTENANCE" ? <button className="btn btn-secondary" onClick={() => run(() => api(`/admin/devices/${id}/maintenance`, { body: { action: "START_MAINTENANCE" } }), "Marked as under maintenance")}>Start maintenance</button> : null}
                {d.maintenanceStatus !== "UNDER_REPAIR" ? <button className="btn btn-secondary" onClick={() => run(() => api(`/admin/devices/${id}/maintenance`, { body: { action: "START_REPAIR" } }), "Marked as under repair")}>Start repair</button> : null}
              </div>
            </section>
          ) : null}

          {opsNext.length && (can("devices.transition") || can("devices.archive")) ? (
            <section className="card">
              <h2>Use</h2>
              <div className="btn-row">
                {opsNext.filter((s) => can(s === "ARCHIVED" ? "devices.archive" : "devices.transition")).map((s) => (
                  <button key={s} className={`btn btn-sm ${s === "ARCHIVED" || s === "RETIRED" ? "btn-danger" : "btn-secondary"}`} onClick={() => { setNote(""); setAction({ kind: "operational", to: s }); }}>{OPS_ACTION[s] ?? s}</button>
                ))}
              </div>
            </section>
          ) : null}

          {label ? (
            <section className="card" style={{ textAlign: "center" }}>
              <h2>QR label</h2>
              <img src={label.dataUrl} alt={`QR code for ${d.reference}`} width={180} height={180} />
              <p className="small muted">Issued {fmtDate(d.qrIssuedAt)}. The scan page shows the model and maintenance status only.</p>
              <div className="btn-row" style={{ justifyContent: "center" }}>
                <button className="btn btn-secondary btn-sm" onClick={() => window.print()}><Icon name="printer" />Print label</button>
                <a className="btn btn-ghost btn-sm" href={d.qrUrl!} target="_blank" rel="noopener">Open scan page</a>
                {can("devices.edit") ? <button className="btn btn-ghost btn-sm" onClick={() => { if (confirm("Issue a new QR code? Printed labels with the old code stop working.")) void run(() => api(`/admin/devices/${id}/qr/regenerate`, { method: "POST" }), "New QR code issued"); }}>Regenerate</button> : null}
              </div>
              <div className="print-label" aria-hidden="true">
                <img src={label.dataUrl} alt="" />
                <div><div className="t">{d.manufacturerName} {d.modelName}</div><div>SN {d.serialNumber}</div><div>{d.reference}</div>{d.assetReference ? <div>{d.assetReference}</div> : null}</div>
              </div>
            </section>
          ) : null}

          {d.schedules.length ? (
            <section className="card">
              <h2>Schedule</h2>
              <ul style={{ paddingLeft: 18, margin: 0 }}>{d.schedules.map((s) => <li key={s.id} className="small">{KIND_LABEL[s.kind] ?? s.kind}: {day(s.dueAt)}{s.completedAt ? ` (done ${day(s.completedAt)})` : ""}</li>)}</ul>
            </section>
          ) : null}
        </aside>
      </div>

      <Dialog open={Boolean(action)} onClose={() => setAction(null)} title={action ? (action.kind === "registration" ? REG_ACTION[action.to] : OPS_ACTION[action.to]) ?? action.to : ""}
        footer={<><button className="btn btn-secondary" onClick={() => setAction(null)}>Cancel</button><button className="btn btn-primary" disabled={Boolean(needsNote && !note.trim())} onClick={async () => {
          if (await run(() => api(`/admin/devices/${id}/${action!.kind}`, { body: { to: action!.to, note } }), "Status updated")) setAction(null);
        }}>Confirm</button></>}>
        {action?.to === "APPROVED" ? <p>The device becomes active, a QR code is issued and the customer is notified by e-mail.</p> : null}
        <TextField label={needsNote ? "Message to the customer" : "Note (optional)"} value={note} onChange={setNote} multiline rows={4} max={2000}
          hint={action?.kind === "registration" ? "Shown to the customer in the portal and included in the e-mail." : "Shown in the device history."} required={Boolean(needsNote)} />
      </Dialog>

      <Dialog open={maint.open} onClose={() => setMaint({ ...maint, open: false })} title="Record completed maintenance"
        footer={<><button className="btn btn-secondary" onClick={() => setMaint({ ...maint, open: false })}>Cancel</button><button className="btn btn-primary" onClick={async () => {
          if (await run(() => api(`/admin/devices/${id}/maintenance`, { body: { action: "COMPLETE", date: maint.date, nextMaintenanceAt: maint.next, note: maint.note } }), "Maintenance recorded")) setMaint({ ...maint, open: false });
        }}>Save</button></>}>
        <DateInput label="Completed on" value={maint.date} onChange={(date) => setMaint({ ...maint, date })} />
        <DateInput label="Next maintenance" value={maint.next} onChange={(next) => setMaint({ ...maint, next })} />
        <p className="small muted" style={{ marginTop: -8 }}>{d.maintenanceIntervalMonths ? `Leave empty to plan it ${d.maintenanceIntervalMonths} months after completion.` : "Leave empty if no next date is known (set an interval on the device to plan automatically)."}</p>
        <TextField label="Work performed / note" value={maint.note} onChange={(v) => setMaint({ ...maint, note: v })} multiline />
      </Dialog>

      <Dialog open={transfer.open} onClose={() => setTransfer({ ...transfer, open: false })} title="Transfer ownership"
        footer={<><button className="btn btn-secondary" onClick={() => setTransfer({ ...transfer, open: false })}>Cancel</button><button className="btn btn-primary" disabled={!transfer.customerId || !transfer.reason.trim()} onClick={async () => {
          if (await run(() => api(`/admin/devices/${id}/transfer`, { body: { customerId: transfer.customerId, organizationId: transfer.organizationId || null, reason: transfer.reason } }), "Ownership transferred")) setTransfer({ ...transfer, open: false });
        }}>Transfer</button></>}>
        <TextField label="Find the new owner" value={transfer.q} onChange={(q) => setTransfer({ ...transfer, q, customerId: "" })} placeholder="Name or e-mail" />
        {transfer.results.length ? (
          <div style={{ display: "grid", gap: 6, marginBottom: 12 }}>
            {transfer.results.map((c) => (
              <label key={c.id} className="check"><input type="radio" name="newOwner" checked={transfer.customerId === c.id} onChange={() => setTransfer({ ...transfer, customerId: c.id, organizationId: "" })} />{c.name} <span className="muted small">{c.email}</span></label>
            ))}
          </div>
        ) : null}
        {transfer.customerId ? (
          <SelectField label="Organization" value={transfer.organizationId} onChange={(organizationId) => setTransfer({ ...transfer, organizationId })}
            options={[{ value: "", label: "Personal device" }, ...(transfer.results.find((c) => c.id === transfer.customerId)?.organizations ?? []).map((o) => ({ value: o.id, label: o.name }))]} />
        ) : null}
        <TextField label="Reason" value={transfer.reason} onChange={(reason) => setTransfer({ ...transfer, reason })} required placeholder="e.g. device sold, moved to another patient" />
        <Alert tone="info">Location and department are cleared. The new owner is notified; the previous owner loses access.</Alert>
      </Dialog>
    </>
  );
}
