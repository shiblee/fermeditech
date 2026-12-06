"use client";
// An admin logs a request taken by phone, with the caller's details.
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, SelectField, TextField } from "@/components/admin/ui";
import { SERVICE_TYPE_LABEL } from "@/components/admin/service-labels";

export default function NewService() {
  const can = useCan();
  const types = Object.keys(SERVICE_TYPE_LABEL).filter((t) => can(t === "BREAKDOWN" ? "breakdowns.create" : "service_requests.create"));
  const [f, setF] = useState({ type: types[0] ?? "MAINTENANCE", name: "", email: "", locale: "nl", manufacturerName: "", modelName: "", serialNumber: "", issueDescription: "", street: "", postalCode: "", city: "", phone: "", preferredDate: "", priority: "NORMAL", notifyCustomer: true });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Opened from the Breakdowns section with ?type=BREAKDOWN: start with that type.
  useEffect(() => {
    const t = new URLSearchParams(location.search).get("type");
    if (t && types.includes(t)) setF((x) => ({ ...x, type: t }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });

  return (
    <>
      <div className="page-header"><div><p className="small">{f.type === "BREAKDOWN" ? <a href="/admin/breakdowns">← Breakdowns</a> : <a href="/admin/service">← Maintenance and repair</a>}</p><h1>{f.type === "BREAKDOWN" ? "New breakdown" : "New service request"}</h1></div></div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="card">
        <h2>1. Customer</h2>
        <div className="grid grid-2" style={{ gap: "0 16px" }}>
          <TextField label="Name" value={f.name} onChange={(name) => set({ name })} required />
          <TextField label="E-mail" type="email" value={f.email} onChange={(email) => set({ email })} required />
          <TextField label="Phone" type="tel" value={f.phone} onChange={(phone) => set({ phone })} />
          <SelectField label="Language for e-mails" value={f.locale} onChange={(locale) => set({ locale })} options={[{ value: "nl", label: "Dutch" }, { value: "en", label: "English" }]} keepOrder />
        </div>
      </div>
      <div className="card">
        <h2>2. Request</h2>
          <div className="grid grid-3" style={{ gap: "0 16px" }}>
            <SelectField label="Type" value={f.type} onChange={(type) => set({ type, priority: type === "BREAKDOWN" ? "HIGH" : f.priority })} options={types.map((t) => ({ value: t, label: SERVICE_TYPE_LABEL[t]! }))} />
            <SelectField label="Priority" value={f.priority} onChange={(priority) => set({ priority })} options={["LOW", "NORMAL", "HIGH", "URGENT"].map((p) => ({ value: p, label: p.toLowerCase() }))} />
            {f.type !== "BREAKDOWN" ? <div className="field"><label htmlFor="pd">Preferred date</label><input id="pd" type="date" value={f.preferredDate} onChange={(e) => set({ preferredDate: e.target.value })} /></div> : null}
          </div>
          <div className="grid grid-3" style={{ gap: "0 16px" }}>
            <TextField label="Manufacturer" value={f.manufacturerName} onChange={(manufacturerName) => set({ manufacturerName })} />
            <TextField label="Model" value={f.modelName} onChange={(modelName) => set({ modelName })} />
            <TextField label="Serial number" value={f.serialNumber} onChange={(serialNumber) => set({ serialNumber })} />
          </div>
          <TextField label="Problem / work needed" value={f.issueDescription} onChange={(issueDescription) => set({ issueDescription })} multiline rows={4} required />
          <h3>Service address</h3>
          <div className="grid grid-2" style={{ gap: "0 16px" }}>
            <TextField label="Street and number" value={f.street} onChange={(street) => set({ street })} />
            <TextField label="Postal code" value={f.postalCode} onChange={(postalCode) => set({ postalCode })} />
            <TextField label="City" value={f.city} onChange={(city) => set({ city })} />
          </div>
          <Checkbox label="Send the customer a confirmation e-mail" checked={f.notifyCustomer} onChange={(notifyCustomer) => set({ notifyCustomer })} />
          <button className="btn btn-primary" style={{ marginTop: 12 }} disabled={busy || !f.name.trim() || !f.email.trim() || f.issueDescription.trim().length < 3} onClick={async () => {
            setBusy(true); setError("");
            try {
              const r = await api<{ id: string }>("/admin/service-requests", { body: f });
              location.href = `${f.type === "BREAKDOWN" ? "/admin/breakdowns" : "/admin/service"}/${r.id}`;
            } catch (e) { setError(errorText(e)); setBusy(false); }
          }}>Create request</button>
      </div>
    </>
  );
}
