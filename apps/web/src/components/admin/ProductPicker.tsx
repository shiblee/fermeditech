"use client";
// Pick products (ordered) for page sections or related products.
import { useEffect, useState } from "react";
import { api } from "@/lib/admin-api";

interface Opt { id: string; name: string; manufacturer: string; live: boolean }

export function ProductPicker({ label, value, onChange, exclude, max = 12 }: { label: string; value: string[]; onChange: (ids: string[]) => void; exclude?: string; max?: number }) {
  const [options, setOptions] = useState<Opt[]>([]);
  const [q, setQ] = useState("");
  useEffect(() => {
    api<{ items: { id: string; manufacturer: string; needsVerification: boolean; translations: Record<string, { name: string; status: string } | null> }[] }>("/admin/products?pageSize=100&listing=catalogue").then((r) =>
      setOptions(r.items.filter((p) => p.id !== exclude).map((p) => ({
        id: p.id,
        name: p.translations.nl?.name ?? Object.values(p.translations).find(Boolean)?.name ?? "?",
        manufacturer: p.manufacturer,
        live: !p.needsVerification && Object.values(p.translations).some((t) => t?.status === "PUBLISHED"),
      }))),
    );
  }, [exclude]);
  const selected = value.map((id) => options.find((o) => o.id === id)).filter(Boolean) as Opt[];
  const available = options.filter((o) => !value.includes(o.id) && `${o.name} ${o.manufacturer}`.toLowerCase().includes(q.toLowerCase()));
  const move = (i: number, d: number) => {
    const next = [...value];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x!);
    onChange(next);
  };
  return (
    <fieldset className="repeater-item" style={{ margin: "0 0 16px" }}>
      <legend style={{ fontWeight: 700 }}>{label}</legend>
      {selected.length ? (
        <ol style={{ paddingLeft: 20, margin: "0 0 12px" }}>
          {selected.map((o, i) => (
            <li key={o.id} style={{ marginBottom: 6 }}>
              <span>{o.name} <span className="muted small">· {o.manufacturer}{o.live ? "" : " · not live (hidden on the website)"}</span></span>
              <span className="btn-row" style={{ display: "inline-flex", marginLeft: 8 }}>
                <button type="button" className="btn btn-ghost btn-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${o.name} up`}>↑</button>
                <button type="button" className="btn btn-ghost btn-sm" disabled={i === selected.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${o.name} down`}>↓</button>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => onChange(value.filter((x) => x !== o.id))}>Remove</button>
              </span>
            </li>
          ))}
        </ol>
      ) : <p className="muted small">None selected.</p>}
      {value.length < max ? (
        <div style={{ display: "flex", gap: 8 }}>
          <input type="search" placeholder="Search products…" aria-label="Search products to add" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Add product" value="" onChange={(e) => e.target.value && onChange([...value, e.target.value])}>
            <option value="">Add…</option>
            {available.slice(0, 50).map((o) => <option key={o.id} value={o.id}>{o.name} ({o.manufacturer})</option>)}
          </select>
        </div>
      ) : null}
    </fieldset>
  );
}
