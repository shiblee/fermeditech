"use client";
// Staff logs a request taken by phone. The customer must exist (or is created from the Customers page).
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, SelectField, TextField } from "@/components/admin/ui";
import { SERVICE_TYPE_LABEL } from "@/components/admin/service-labels";

interface Customer { id: string; name: string; email: string; phone: string | null; street?: string | null; postalCode?: string | null; city?: string | null; devices?: { id: string; manufacturerName: string; modelName: string; serialNumber: string; registrationStatus: string }[] }

export default function NewService() {
  const can = useCan();
  const types = Object.keys(SERVICE_TYPE_LABEL).filter((t) => can(t === "BREAKDOWN" ? "breakdowns.create" : "service_requests.create"));
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Customer[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [f, setF] = useState({ type: types[0] ?? "MAINTENANCE", deviceId: "", manufacturerName: "", modelName: "", serialNumber: "", issueDescription: "", street: "", postalCode: "", city: "", phone: "", preferredDate: "", priority: "NORMAL", notifyCustomer: true });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.length < 2 || customer) return;
    const h = setTimeout(() => api(`/admin/customers?q=${encodeURIComponent(q)}&pageSize=8`).then((r) => setResults(r.items)), 250);
    return () => clearTimeout(h);
  }, [q, customer]);
  const pick = async (c: Customer) => {
    const full = await api<Customer>(`/admin/customers/${c.id}`);
    setCustomer(full);
    setF((x) => ({ ...x, street: full.street ?? "", postalCode: full.postalCode ?? "", city: full.city ?? "", phone: full.phone ?? "" }));
  };
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const devices = customer?.devices?.filter((d) => d.registrationStatus === "APPROVED") ?? [];

  return (
    <>
      <div className="page-header"><div><p className="small"><a href="/admin/service">← Service queue</a></p><h1>New service request</h1><p>For requests taken by phone or e-mail. The customer receives the usual confirmation.</p></div></div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="card">
        <h2>1. Customer</h2>
        {customer ? (
          <p><strong>{customer.name}</strong> · {customer.email} <button className="btn btn-ghost btn-sm" onClick={() => { setCustomer(null); setResults([]); }}>Change</button></p>
        ) : (
          <>
            <TextField label="Find customer" value={q} onChange={setQ} placeholder="Name, e-mail or phone" hint="Not found? Create the customer under Customers first." />
            {results.map((c) => <button key={c.id} className="btn btn-ghost" style={{ display: "block", textAlign: "left" }} onClick={() => void pick(c)}>{c.name} <span className="muted small">{c.email}</span></button>)}
          </>
        )}
      </div>
      {customer ? (
        <div className="card">
          <h2>2. Request</h2>
          <div className="grid grid-3" style={{ gap: "0 16px" }}>
            <SelectField label="Type" value={f.type} onChange={(type) => set({ type, priority: type === "BREAKDOWN" ? "HIGH" : f.priority })} options={types.map((t) => ({ value: t, label: SERVICE_TYPE_LABEL[t]! }))} />
            <SelectField label="Priority" value={f.priority} onChange={(priority) => set({ priority })} options={["LOW", "NORMAL", "HIGH", "URGENT"].map((p) => ({ value: p, label: p.toLowerCase() }))} />
            {f.type !== "BREAKDOWN" ? <div className="field"><label htmlFor="pd">Preferred date</label><input id="pd" type="date" value={f.preferredDate} onChange={(e) => set({ preferredDate: e.target.value })} /></div> : null}
          </div>
          <SelectField label="Device" value={f.deviceId} onChange={(deviceId) => set({ deviceId })} options={[{ value: "", label: devices.length ? "Not a registered device" : "Customer has no registered devices" }, ...devices.map((d) => ({ value: d.id, label: `${d.manufacturerName} ${d.modelName} · SN ${d.serialNumber}` }))]} />
          {!f.deviceId ? (
            <div className="grid grid-3" style={{ gap: "0 16px" }}>
              <TextField label="Manufacturer" value={f.manufacturerName} onChange={(manufacturerName) => set({ manufacturerName })} />
              <TextField label="Model" value={f.modelName} onChange={(modelName) => set({ modelName })} />
              <TextField label="Serial number" value={f.serialNumber} onChange={(serialNumber) => set({ serialNumber })} />
            </div>
          ) : null}
          <TextField label="Problem / work needed" value={f.issueDescription} onChange={(issueDescription) => set({ issueDescription })} multiline rows={4} required />
          <h3>Service address</h3>
          <div className="grid grid-2" style={{ gap: "0 16px" }}>
            <TextField label="Street and number" value={f.street} onChange={(street) => set({ street })} />
            <TextField label="Phone on site" value={f.phone} onChange={(phone) => set({ phone })} />
            <TextField label="Postal code" value={f.postalCode} onChange={(postalCode) => set({ postalCode })} />
            <TextField label="City" value={f.city} onChange={(city) => set({ city })} />
          </div>
          <Checkbox label="Send the customer a confirmation e-mail" checked={f.notifyCustomer} onChange={(notifyCustomer) => set({ notifyCustomer })} />
          <button className="btn btn-primary" style={{ marginTop: 12 }} disabled={busy || f.issueDescription.trim().length < 3} onClick={async () => {
            setBusy(true); setError("");
            try {
              const r = await api<{ id: string }>("/admin/service-requests", { body: { ...f, customerId: customer.id, deviceId: f.deviceId || null } });
              location.href = `/admin/service/${r.id}`;
            } catch (e) { setError(errorText(e)); setBusy(false); }
          }}>Create request</button>
        </div>
      ) : null}
    </>
  );
}
