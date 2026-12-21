"use client";
// Customer portal (admin) → a repair job: branch, dates, contact, status, invoice, work order and invoice files,
// the repaired devices (with photo and work performed) and loan equipment. The order number is given by the server
// when the job is first saved and cannot be changed. Used for new and existing jobs, of a
// customer (customerId, with a branch) or of a personal account (accountId, without branch).
import { useEffect, useId, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Checkbox, SelectField, SkeletonRows, TextField, useToast } from "./ui";
import { fieldErrorsOf, FilePicker, INVOICE_STATUSES, JOB_STATUSES, type FileRef } from "./CustomerPortalAdmin";

interface Loc { id: string; name: string; contactName: string; phone: string }
interface Item { brand: string; model: string; serialNumber: string; runningHours: string; workPerformed: string; photo: FileRef | null }
interface Loan { brand: string; model: string; serialNumber: string; deliveredOn: string; returnedOn: string; notes: string }
interface Form {
  locationId: string; orderNumber: string; status: string; pickupDate: string; deliveryDate: string; contactName: string; contactPhone: string;
  invoiceStatus: string; workOrder: FileRef | null; invoice: FileRef | null; notes: string; items: Item[]; loans: Loan[]; notify: boolean;
}

const BRANDS = ["Caire", "Cilinder", "DeVilbiss", "Inogen", "Invacare", "Kröber", "Philips", "SeQual", "Visionaire", "Weinmann"];
const OTHER = "__other";

/** Brand: a drop-down of the usual brands; "Other brand…" shows a text box for any other name. */
function BrandField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const id = useId();
  const [other, setOther] = useState(value !== "" && !BRANDS.includes(value));
  return (
    <div className="field">
      <label htmlFor={id}>Brand<span className="req-star" aria-hidden="true"> *</span></label>
      <select id={id} value={other ? OTHER : value} aria-invalid={error ? true : undefined}
        onChange={(e) => { const v = e.target.value; if (v === OTHER) { setOther(true); onChange(""); } else { setOther(false); onChange(v); } }}>
        <option value="">Choose a brand…</option>
        {BRANDS.map((b) => <option key={b} value={b}>{b}</option>)}
        <option value={OTHER}>Other brand…</option>
      </select>
      {other ? <input type="text" aria-label="Brand name" placeholder="Brand name" autoFocus={value === ""} value={value} onChange={(e) => onChange(e.target.value)} /> : null}
      {error ? <span className="error">{error}</span> : null}
    </div>
  );
}
const EMPTY_ITEM: Item = { brand: "", model: "", serialNumber: "", runningHours: "", workPerformed: "", photo: null };
const EMPTY_LOAN: Loan = { brand: "", model: "", serialNumber: "", deliveredOn: "", returnedOn: "", notes: "" };

export function CustomerJobEditor({ customerId = "", accountId, jobId, onChangeCustomer }: { customerId?: string; accountId?: string; jobId?: string; onChangeCustomer?: () => void }) {
  const toast = useToast();
  const [customer, setCustomer] = useState<{ name: string; locations: Loc[] } | null>(null);
  const [f, setF] = useState<Form | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const personal = Boolean(accountId);
  const back = "/admin/jobs";
  const customerHref = personal ? `/admin/customer-accounts/${accountId}` : `/admin/customers/${customerId}`;

  useEffect(() => {
    (async () => {
      if (personal) {
        const a = await api<{ name: string; email: string }>(`/admin/customer-accounts/${accountId}`);
        setCustomer({ name: a.name, locations: [] });
      } else {
        const c = await api<{ organization: { name: string }; locations: Loc[] }>(`/admin/customers/${customerId}`);
        setCustomer({ name: c.organization.name, locations: c.locations });
      }
      if (!jobId) {
        setF({ locationId: "", orderNumber: "", status: "PLANNED", pickupDate: "", deliveryDate: "", contactName: "", contactPhone: "", invoiceStatus: "NONE",
          workOrder: null, invoice: null, notes: "", items: [{ ...EMPTY_ITEM }], loans: [], notify: false });
        return;
      }
      const j = await api<any>(`/admin/customer-jobs/${jobId}`);
      setF({
        locationId: j.location?.id ?? "", orderNumber: j.orderNumber ?? "", status: j.status, pickupDate: j.pickupDate ?? "", deliveryDate: j.deliveryDate ?? "",
        contactName: j.contactName, contactPhone: j.contactPhone, invoiceStatus: j.invoiceStatus, workOrder: j.workOrder, invoice: j.invoice, notes: j.notes,
        items: j.items.map((i: any) => ({ brand: i.brand, model: i.model, serialNumber: i.serialNumber, runningHours: i.runningHours, workPerformed: i.workPerformed, photo: i.photo })),
        loans: j.loans.map((l: any) => ({ brand: l.brand, model: l.model, serialNumber: l.serialNumber, deliveredOn: l.deliveredOn ?? "", returnedOn: l.returnedOn ?? "", notes: l.notes })),
        notify: false,
      });
    })().catch((e) => setError(errorText(e)));
  }, [customerId, accountId, personal, jobId]);

  if (error) return <><p><a href={back}>← Back</a></p><Alert tone="danger">{error}</Alert></>;
  if (!f || !customer) return <SkeletonRows rows={10} />;

  const set = (patch: Partial<Form>) => setF({ ...f, ...patch });
  const setItem = (i: number, patch: Partial<Item>) => set({ items: f.items.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
  const setLoan = (i: number, patch: Partial<Loan>) => set({ loans: f.loans.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
  const pickLocation = (locationId: string) => {
    const l = customer.locations.find((x) => x.id === locationId);
    set({ locationId, contactName: f.contactName || l?.contactName || "", contactPhone: f.contactPhone || l?.phone || "" });
  };

  const save = async () => {
    setBusy(true); setErrs({});
    const body = {
      locationId: f.locationId, status: f.status, pickupDate: f.pickupDate || null, deliveryDate: f.deliveryDate || null,
      contactName: f.contactName, contactPhone: f.contactPhone, invoiceStatus: f.invoiceStatus, workOrderFileId: f.workOrder?.id ?? null, invoiceFileId: f.invoice?.id ?? null,
      notes: f.notes, notify: f.notify,
      items: f.items.filter((i) => i.brand.trim() || i.model.trim() || i.serialNumber.trim()).map(({ photo, ...i }) => ({ ...i, photoFileId: photo?.id ?? null })),
      loans: f.loans.filter((l) => l.brand.trim() || l.model.trim() || l.serialNumber.trim()).map((l) => ({ ...l, deliveredOn: l.deliveredOn || null, returnedOn: l.returnedOn || null })),
    };
    try {
      const r = jobId ? await api<{ notified: number }>(`/admin/customer-jobs/${jobId}`, { method: "PUT", body })
        : await api<{ notified: number }>(personal ? `/admin/customer-accounts/${accountId}/jobs` : `/admin/customers/${customerId}/jobs`, { body });
      toast(r.notified ? (personal ? `Repair job saved; ${customer?.name ?? "the customer"} has been e-mailed` : `Repair job saved; ${r.notified} account(s) e-mailed`) : "Repair job saved");
      location.href = back;
    } catch (e) {
      const fe = fieldErrorsOf(e);
      if (fe) { setErrs(fe); toast(Object.values(fe)[0] ?? "Check the form", true); } else toast(errorText(e), true);
      setBusy(false);
    }
  };

  return (
    <>
      <p style={{ margin: "0 0 8px" }}><a href={back}>← Jobs</a></p>
      <div className="page-header">
        <div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            {jobId ? "Repair job" : "New repair job"}
            {f.orderNumber ? <span className="order-badge">Order #{f.orderNumber}</span>
              : <span className="order-badge pending" title="Order numbers go up by one for every new repair job">{jobId ? "No order number" : "Order number given when saved"}</span>}
          </h1>
          <p className="muted" style={{ margin: 0 }}>
            {personal ? "Customer" : "Organisation"}: <a href={customerHref}>{customer.name}</a>
            {onChangeCustomer ? <> · <button type="button" onClick={onChangeCustomer} style={{ background: "none", border: 0, padding: 0, font: "inherit", color: "var(--color-primary)", textDecoration: "underline", cursor: "pointer" }}>Change customer</button></> : null}
          </p>
        </div>
        <div className="btn-row">
          <a className="btn btn-secondary" href={back}>Cancel</a>
          <button className="btn btn-primary" disabled={busy || (!personal && !f.locationId)} onClick={save}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>

      <div className={jobId ? "split" : undefined}>
        <section className="card">
          {personal ? null : (
            <div className="form-group">
              <h3>Branch</h3>
              <SelectField label="Branch *" keepOrder value={f.locationId} onChange={pickLocation}
                options={[{ value: "", label: "Choose a branch…" }, ...customer.locations.map((l) => ({ value: l.id, label: l.name }))]} />
              {errs.locationId ? <p className="small" style={{ color: "var(--color-danger)", margin: 0 }}>{errs.locationId}</p> : null}
            </div>
          )}
          <div className="form-group">
            <h3>Dates</h3>
            <div className="grid grid-2">
              <TextField label="Pickup date" type="date" value={f.pickupDate} onChange={(pickupDate) => set({ pickupDate })} error={errs.pickupDate} />
              <TextField label="Delivery date" type="date" value={f.deliveryDate} onChange={(deliveryDate) => set({ deliveryDate })} error={errs.deliveryDate} />
            </div>
          </div>
          <div className="form-group">
            <h3>Contact</h3>
            <div className="grid grid-2">
              <TextField label="Contact person" value={f.contactName} onChange={(contactName) => set({ contactName })} error={errs.contactName} />
              <TextField label="Contact phone" type="tel" value={f.contactPhone} onChange={(contactPhone) => set({ contactPhone })} error={errs.contactPhone} />
            </div>
          </div>
          <div className="form-group">
            <h3>Status</h3>
            <div className="grid grid-2">
              <SelectField label="Repair status" keepOrder value={f.status} onChange={(status) => set({ status })} options={JOB_STATUSES} />
              <SelectField label="Invoice" keepOrder value={f.invoiceStatus} onChange={(invoiceStatus) => set({ invoiceStatus })} options={INVOICE_STATUSES} />
            </div>
            <TextField label="Remarks (shown to the customer)" multiline rows={3} value={f.notes} onChange={(notes) => set({ notes })} />
          </div>
        </section>
        {/* Work order and invoice are added once the job exists (not in the New repair job form). */}
        {jobId ? (
          <aside className="card">
            <h2 style={{ marginTop: 0 }}>Documents</h2>
            <FilePicker customerId={customerId} accountId={accountId} label="Work order (werkbon, PDF)" value={f.workOrder} onChange={(workOrder) => set({ workOrder })} />
            <FilePicker customerId={customerId} accountId={accountId} label="Invoice (factuur, PDF)" value={f.invoice} onChange={(invoice) => set({ invoice })} />
          </aside>
        ) : null}
      </div>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="page-header" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Repaired devices ({f.items.length})</h2>
          <button className="btn btn-secondary btn-sm" onClick={() => set({ items: [...f.items, { ...EMPTY_ITEM }] })}>Add device</button>
        </div>
        {!f.items.length ? <p className="muted">No devices yet.</p> : f.items.map((it, i) => (
          <div key={i} className="device-card" role="group" aria-label={`Device ${i + 1}`}>
            <header>
              <strong>Device {i + 1}{it.brand ? ` · ${[it.brand, it.model].filter(Boolean).join(" ")}` : ""}</strong>
              <div className="btn-row">
                <button type="button" className="btn btn-ghost btn-sm" title="A copy with the same brand, model and work, for another serial number"
                  onClick={() => set({ items: [...f.items.slice(0, i + 1), { ...it, serialNumber: "", runningHours: "" }, ...f.items.slice(i + 1)] })}>Duplicate</button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ items: f.items.filter((_, n) => n !== i) })}>Remove</button>
              </div>
            </header>
            <div className="grid grid-4">
              <BrandField value={it.brand} onChange={(brand) => setItem(i, { brand })} error={errs[`items.${i}.brand`]} />
              <TextField label="Model" value={it.model} onChange={(model) => setItem(i, { model })} />
              <TextField label="Serial number" value={it.serialNumber} onChange={(serialNumber) => setItem(i, { serialNumber })} />
              <TextField label="Running hours" value={it.runningHours} onChange={(runningHours) => setItem(i, { runningHours })} />
            </div>
            <div className="grid" style={{ gridTemplateColumns: "minmax(0, 1fr) 220px", alignItems: "start", marginTop: 12 }}>
              <TextField label="Work performed" multiline rows={3} value={it.workPerformed} onChange={(workPerformed) => setItem(i, { workPerformed })} />
              <FilePicker customerId={customerId} accountId={accountId} label="Photo" image accept="image/jpeg,image/png,image/webp" value={it.photo} onChange={(photo) => setItem(i, { photo })} />
            </div>
          </div>
        ))}
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="page-header" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Loan equipment ({f.loans.length})</h2>
          <button className="btn btn-secondary btn-sm" onClick={() => set({ loans: [...f.loans, { ...EMPTY_LOAN }] })}>Add loan device</button>
        </div>
        {!f.loans.length ? <p className="muted">No loan equipment for this repair (the customer sees “no loan equipment supplied”).</p> : f.loans.map((l, i) => (
          <div key={i} className="device-card" role="group" aria-label={`Loan device ${i + 1}`}>
            <header>
              <strong>Loan device {i + 1}{l.brand ? ` · ${[l.brand, l.model].filter(Boolean).join(" ")}` : ""}</strong>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => set({ loans: f.loans.filter((_, n) => n !== i) })}>Remove</button>
            </header>
            <div className="grid grid-3">
              <BrandField value={l.brand} onChange={(brand) => setLoan(i, { brand })} error={errs[`loans.${i}.brand`]} />
              <TextField label="Model" value={l.model} onChange={(model) => setLoan(i, { model })} />
              <TextField label="Serial number" value={l.serialNumber} onChange={(serialNumber) => setLoan(i, { serialNumber })} />
              <TextField label="Delivered on" type="date" value={l.deliveredOn} onChange={(deliveredOn) => setLoan(i, { deliveredOn })} />
              <TextField label="Returned on" type="date" value={l.returnedOn} onChange={(returnedOn) => setLoan(i, { returnedOn })} />
              <TextField label="Notes" value={l.notes} onChange={(notes) => setLoan(i, { notes })} />
            </div>
          </div>
        ))}
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <Checkbox label="E-mail the customer when saving" checked={f.notify} onChange={(notify) => set({ notify })}
          hint={personal ? "Sent to this person, with the status and a link to the portal." : "Sent to the customer's accounts that see this branch, with the status and a link to the portal."} />
      </section>

      <div className="btn-row" style={{ marginTop: 16, justifyContent: "flex-end" }}>
        <a className="btn btn-secondary" href={back}>Cancel</a>
        <button className="btn btn-primary" disabled={busy || (!personal && !f.locationId)} onClick={save}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </>
  );
}
