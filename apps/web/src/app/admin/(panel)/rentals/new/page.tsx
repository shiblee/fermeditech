"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, SelectField, TextField } from "@/components/admin/ui";

export default function NewRental() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<{ id: string; name: string; email: string }[]>([]);
  const [customer, setCustomer] = useState<{ id: string; name: string; street?: string | null; postalCode?: string | null; city?: string | null; phone?: string | null } | null>(null);
  const [products, setProducts] = useState<{ id: string; name: string; manufacturer: string }[]>([]);
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ productId: "", startsAt: today, endsAt: today, deliveryMethod: "DELIVERY", street: "", postalCode: "", city: "", phone: "", notes: "" });
  const [available, setAvailable] = useState<boolean | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { fetch("/api/public/rentals/products").then((r) => r.json()).then((d) => { setProducts(d.items); setF((x) => ({ ...x, productId: d.items[0]?.id ?? "" })); }); }, []);
  useEffect(() => {
    if (q.length < 2 || customer) return;
    const h = setTimeout(() => api(`/admin/customers?q=${encodeURIComponent(q)}&pageSize=8`).then((r) => setResults(r.items)), 250);
    return () => clearTimeout(h);
  }, [q, customer]);
  useEffect(() => {
    if (!f.productId || f.endsAt < f.startsAt) return setAvailable(null);
    fetch(`/api/public/rentals/availability?productId=${f.productId}&from=${f.startsAt}&to=${f.endsAt}`).then((r) => (r.ok ? r.json() : null)).then((d) => setAvailable(d ? d.available : null));
  }, [f.productId, f.startsAt, f.endsAt]);
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  return (
    <>
      <div className="page-header"><div><p className="small"><a href="/admin/rentals">← Rentals</a></p><h1>New rental booking</h1><p>For bookings by phone. Allocate units and confirm on the next page.</p></div></div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {!products.length ? <Alert tone="info">No products are available for rental. Enable “For rental” on a published product first.</Alert> : null}
      <div className="card">
        {customer ? <p>Customer: <strong>{customer.name}</strong> <button className="btn btn-ghost btn-sm" onClick={() => setCustomer(null)}>Change</button></p> : (
          <>
            <TextField label="Customer" value={q} onChange={setQ} placeholder="Search name or e-mail" hint="Not found? Create the customer under Customers first." />
            {results.map((c) => <button key={c.id} className="btn btn-ghost" style={{ display: "block", textAlign: "left" }} onClick={async () => {
              const full = await api(`/admin/customers/${c.id}`);
              setCustomer(full);
              setF((x) => ({ ...x, street: full.street ?? "", postalCode: full.postalCode ?? "", city: full.city ?? "", phone: full.phone ?? "" }));
            }}>{c.name} <span className="muted small">{c.email}</span></button>)}
          </>
        )}
        <SelectField label="Product" value={f.productId} onChange={(productId) => set({ productId })} options={products.map((p) => ({ value: p.id, label: `${p.name} (${p.manufacturer})` }))} />
        <div className="grid grid-3" style={{ gap: "0 16px" }}>
          <div className="field"><label htmlFor="s">From</label><input id="s" type="date" min={today} value={f.startsAt} onChange={(e) => set({ startsAt: e.target.value })} /></div>
          <div className="field"><label htmlFor="e">Until (inclusive)</label><input id="e" type="date" min={f.startsAt} value={f.endsAt} onChange={(e) => set({ endsAt: e.target.value })} /></div>
          <SelectField label="Delivery" value={f.deliveryMethod} onChange={(deliveryMethod) => set({ deliveryMethod })} options={[{ value: "DELIVERY", label: "Delivery" }, { value: "PICKUP", label: "Pick-up" }]} />
        </div>
        {available !== null ? <Alert tone={available ? "success" : "warning"}>{available ? "A unit is available for this whole period." : "No unit is free for the whole period. You can still create the request."}</Alert> : null}
        {f.deliveryMethod === "DELIVERY" ? (
          <div className="grid grid-2" style={{ gap: "0 16px" }}>
            <TextField label="Street and number" value={f.street} onChange={(street) => set({ street })} />
            <TextField label="Phone" value={f.phone} onChange={(phone) => set({ phone })} />
            <TextField label="Postal code" value={f.postalCode} onChange={(postalCode) => set({ postalCode })} />
            <TextField label="City" value={f.city} onChange={(city) => set({ city })} />
          </div>
        ) : null}
        <TextField label="Customer notes" value={f.notes} onChange={(notes) => set({ notes })} multiline rows={2} />
        <button className="btn btn-primary" disabled={!customer || !f.productId} onClick={async () => {
          setError("");
          try { const r = await api<{ id: string }>("/admin/rentals", { body: { ...f, customerId: customer!.id, productIds: [f.productId] } }); location.href = `/admin/rentals/${r.id}`; } catch (e) { setError(errorText(e)); }
        }}>Create booking</button>
      </div>
    </>
  );
}
