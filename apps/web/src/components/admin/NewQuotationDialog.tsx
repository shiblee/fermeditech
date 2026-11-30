"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Dialog, SelectField, TextField } from "./ui";
import { SOURCE_LABEL } from "./quote-labels";

/** "New quotation" dialog, also used from customer and service pages (?customerId=…&sourceType=…&sourceId=…). */
export function NewQuotationDialog({ open, onClose, preset }: { open: boolean; onClose: () => void; preset?: { customerId?: string; customerName?: string; sourceType?: string; sourceId?: string } }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: string; name: string; email: string }[]>([]);
  const [customer, setCustomer] = useState<{ id: string; name: string } | null>(preset?.customerId ? { id: preset.customerId, name: preset.customerName ?? "" } : null);
  const [f, setF] = useState({ title: "", sourceType: preset?.sourceType ?? "SALES" });
  const [error, setError] = useState("");
  useEffect(() => {
    if (q.length < 2 || customer) return;
    const h = setTimeout(() => api(`/admin/customers?q=${encodeURIComponent(q)}&pageSize=8`).then((r) => setResults(r.items)), 250);
    return () => clearTimeout(h);
  }, [q, customer]);
  return (
    <Dialog open={open} onClose={onClose} title="New quotation"
      footer={<><button className="btn btn-secondary" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={!customer} onClick={async () => {
        try { const r = await api<{ id: string }>("/admin/quotations", { body: { customerId: customer!.id, title: f.title, sourceType: f.sourceType, sourceId: preset?.sourceId ?? null } }); location.href = `/admin/quotations/${r.id}`; } catch (e) { setError(errorText(e)); }
      }}>Create draft</button></>}>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {customer ? <p>Customer: <strong>{customer.name}</strong> {!preset?.customerId ? <button className="btn btn-ghost btn-sm" onClick={() => setCustomer(null)}>Change</button> : null}</p> : (
        <>
          <TextField label="Customer" value={q} onChange={setQ} placeholder="Search name or e-mail" />
          {results.map((c) => <button key={c.id} className="btn btn-ghost" style={{ display: "block", textAlign: "left" }} onClick={() => setCustomer(c)}>{c.name} <span className="muted small">{c.email}</span></button>)}
        </>
      )}
      <TextField label="Title" value={f.title} onChange={(title) => setF({ ...f, title })} placeholder="e.g. Portable oxygen concentrator" />
      {!preset?.sourceType ? <SelectField label="Kind" value={f.sourceType} onChange={(sourceType) => setF({ ...f, sourceType })} options={Object.entries(SOURCE_LABEL).map(([value, label]) => ({ value, label }))} /> : null}
    </Dialog>
  );
}

