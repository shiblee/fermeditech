"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { slugify } from "@fermeditech/shared";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { AVAIL_LABEL } from "@/components/admin/catalogue-constants";
import { Alert, Dialog, Empty, Pagination, SelectField, SkeletonRows, StatusBadge, TextField, useToast } from "@/components/admin/ui";

interface Row {
  id: string; manufacturer: string; category: string; modelNumber: string | null; sku: string | null; availability: string; availabilityMode: string;
  saleEnabled: boolean; rentalEnabled: boolean; isFeatured: boolean; isCatalogueListed: boolean; needsVerification: boolean; deletedAt: string | null;
  documents: number; units: number; image: string | null;
  translations: Record<string, { name: string; status: string; completeness: number } | null>;
}
interface Opt { id: string; name: string }


function ProductsInner() {
  const can = useCan();
  const toast = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const [f, setF] = useState({ q: sp.get("q") ?? "", categoryId: "", manufacturerId: "", availability: "", status: "", verification: sp.get("verification") ?? "", listing: "", deleted: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number; locales: string[] } | null>(null);
  const [cats, setCats] = useState<Opt[]>([]);
  const [makers, setMakers] = useState<Opt[]>([]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ manufacturerId: "", categoryId: "", locale: "nl", name: "", slug: "" });
  const [importing, setImporting] = useState(false);
  const [csv, setCsv] = useState("");
  const [plan, setPlan] = useState<{ plan: { row: number; sku: string; action: string; error?: string }[]; summary: { create: number; update: number; errors: number } } | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page), pageSize: "25" });
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/products?${qs}`).then((d) => { setData(d); setSel(new Set()); }).catch((e) => setError(errorText(e)));
  }, [f, page]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    api<{ items: { id: string; translations: Record<string, { name: string }> }[] }>("/admin/categories").then((r) => setCats(r.items.map((c) => ({ id: c.id, name: c.translations.nl?.name ?? Object.values(c.translations)[0]?.name ?? "?" }))));
    api<{ items: Opt[] }>("/admin/manufacturers").then((r) => setMakers(r.items));
  }, []);

  const setFilter = (patch: Partial<typeof f>) => { setF({ ...f, ...patch }); setPage(1); };
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const bulk = async (body: Record<string, unknown>) => {
    try {
      const r = await api<{ updated: number; skipped: number; results?: { ok: boolean; error?: string }[] }>("/admin/products/bulk", { body: { ...body, ids: [...sel] } });
      const reasons = [...new Set((r.results ?? []).filter((x) => !x.ok).map((x) => x.error))].join("; ");
      toast(`${r.updated} updated${r.skipped ? `, ${r.skipped} skipped${reasons ? ` (${reasons})` : ""}` : ""}`, r.skipped > 0 && r.updated === 0);
      load();
    } catch (e) {
      toast(errorText(e), true);
    }
  };
  const create = async () => {
    try {
      const r = await api<{ id: string }>("/admin/products", { body: form });
      router.push(`/admin/products/${r.id}`);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const runImport = async (dryRun: boolean) => {
    setError("");
    try {
      const r = await api("/admin/products/import", { body: { csv, dryRun } });
      if (dryRun) setPlan(r);
      else {
        toast(`Imported: ${r.summary.create} created, ${r.summary.update} updated`);
        setImporting(false);
        setPlan(null);
        setCsv("");
        load();
      }
    } catch (e) {
      setError(errorText(e));
    }
  };

  const all = data?.items ?? [];
  const allSelected = all.length > 0 && all.every((r) => sel.has(r.id));

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Products</h1>
          <p>Catalogue entries (models). Products appear on the website only after verification and publication per language.</p>
        </div>
        <div className="btn-row">
          {can("products.export") ? <a className="btn btn-secondary" href="/api/admin/products/export/csv">Export CSV</a> : null}
          {can("products.import") ? <button className="btn btn-secondary" onClick={() => { setImporting(true); setPlan(null); setError(""); }}>Import CSV</button> : null}
          {can("products.create") ? <button className="btn btn-primary" onClick={() => { setError(""); setCreating(true); }}>New product</button> : null}
        </div>
      </div>
      {error && !creating && !importing ? <Alert tone="danger">{error}</Alert> : null}

      <div className="toolbar">
        <input type="search" placeholder="Name, model, SKU or manufacturer…" aria-label="Search products" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
        <select aria-label="Category" value={f.categoryId} onChange={(e) => setFilter({ categoryId: e.target.value })}><option value="">All categories</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select aria-label="Manufacturer" value={f.manufacturerId} onChange={(e) => setFilter({ manufacturerId: e.target.value })}><option value="">All manufacturers</option>{makers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
        <select aria-label="Verification" value={f.verification} onChange={(e) => setFilter({ verification: e.target.value })}><option value="">Any verification</option><option value="pending">Needs verification</option><option value="verified">Verified</option></select>
        <select aria-label="Status" value={f.status} onChange={(e) => setFilter({ status: e.target.value })}><option value="">Any status</option><option value="PUBLISHED">Published</option><option value="DRAFT">Draft</option><option value="IN_REVIEW">In review</option></select>
        <select aria-label="Listing" value={f.listing} onChange={(e) => setFilter({ listing: e.target.value })}><option value="">Catalogue + repair-only</option><option value="catalogue">Catalogue</option><option value="service">Repair-only (supported equipment)</option></select>
        <label className="check"><input type="checkbox" checked={f.deleted === "1"} onChange={(e) => setFilter({ deleted: e.target.checked ? "1" : "" })} /> Deleted</label>
      </div>

      {sel.size ? (
        <div className="card" style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", padding: 12, marginBottom: 12 }} role="region" aria-label="Bulk actions">
          <strong>{sel.size} selected</strong>
          {can("products.approve") ? <button className="btn btn-secondary btn-sm" onClick={() => { if (confirm(`Confirm that the data of ${sel.size} product(s) has been checked against manufacturer documentation?`)) bulk({ action: "verify" }); }}>Mark verified</button> : null}
          {can("products.publish") ? data?.locales.map((l) => (
            <span key={l} className="btn-row">
              <button className="btn btn-success btn-sm" onClick={() => bulk({ action: "publish", locale: l })}>Publish {l.toUpperCase()}</button>
              <button className="btn btn-secondary btn-sm" onClick={() => bulk({ action: "unpublish", locale: l })}>Unpublish {l.toUpperCase()}</button>
            </span>
          )) : null}
          {can("products.manage") ? (
            <>
              <select aria-label="Set availability" value="" onChange={(e) => e.target.value && bulk({ action: "availability", value: e.target.value })} style={{ width: "auto" }}>
                <option value="">Set availability…</option>
                {Object.entries(AVAIL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className="btn btn-secondary btn-sm" onClick={() => bulk({ action: "featured", value: true })}>Feature</button>
              <button className="btn btn-secondary btn-sm" onClick={() => bulk({ action: "featured", value: false })}>Unfeature</button>
            </>
          ) : null}
          <button className="btn btn-ghost btn-sm" onClick={() => setSel(new Set())}>Clear</button>
        </div>
      ) : null}

      {!data ? <SkeletonRows /> : all.length === 0 ? <div className="card"><Empty title="No products found">Change the filters or create a product.</Empty></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th scope="col"><input type="checkbox" aria-label="Select all on this page" checked={allSelected} onChange={() => setSel(allSelected ? new Set() : new Set(all.map((r) => r.id)))} /></th>
                  <th scope="col">Product</th>
                  <th scope="col">Category</th>
                  <th scope="col">Availability</th>
                  {data.locales.map((l) => <th key={l} scope="col">{l.toUpperCase()}</th>)}
                  <th scope="col">Data</th>
                </tr>
              </thead>
              <tbody>
                {all.map((p) => {
                  const name = p.translations.nl?.name ?? Object.values(p.translations).find(Boolean)?.name ?? "(untitled)";
                  return (
                    <tr key={p.id}>
                      <td><input type="checkbox" aria-label={`Select ${name}`} checked={sel.has(p.id)} onChange={() => toggle(p.id)} /></td>
                      <td>
                        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                          <span className="media-thumb" style={{ width: 56, height: 42, borderRadius: 6, flex: "none" }}>{p.image ? <img src={p.image} alt="" /> : null}</span>
                          <span>
                            <a href={`/admin/products/${p.id}`} style={{ fontWeight: 600 }}>{name}</a>
                            {p.isFeatured ? <span className="badge badge-info" style={{ marginLeft: 6 }}>Featured</span> : null}
                            <div className="muted small">{p.manufacturer}{p.modelNumber ? ` · ${p.modelNumber}` : ""}{p.sku ? ` · ${p.sku}` : ""}{!p.isCatalogueListed ? " · repair-only" : ""}</div>
                            {can("inventory.view") ? <a className="small" href={`/admin/assignments/products/${p.id}`}>Units, assignments &amp; history{p.units ? ` (${p.units})` : ""}</a> : null}
                          </span>
                        </div>
                      </td>
                      <td className="small">{p.category}</td>
                      <td className="small">{AVAIL_LABEL[p.availability]}{p.availabilityMode === "INVENTORY" ? <div className="muted">from inventory ({p.units})</div> : null}</td>
                      {data.locales.map((l) => (
                        <td key={l}><StatusBadge status={p.translations[l]?.status} />{p.translations[l] ? <div className="muted small">{p.translations[l]!.completeness}%</div> : null}</td>
                      ))}
                      <td>{p.deletedAt ? <span className="badge badge-danger">Deleted</span> : p.needsVerification ? <span className="badge badge-warning">Verify</span> : <span className="badge badge-success">Verified</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}

      <Dialog open={creating} onClose={() => setCreating(false)} title="New product" footer={<>
        <button className="btn btn-secondary" onClick={() => setCreating(false)}>Cancel</button>
        <button className="btn btn-primary" disabled={!form.manufacturerId || !form.categoryId || !form.name || !form.slug} onClick={create}>Create draft</button>
      </>}>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <SelectField label="Manufacturer" value={form.manufacturerId} onChange={(manufacturerId) => setForm({ ...form, manufacturerId })} options={[{ value: "", label: "Choose…" }, ...makers.map((m) => ({ value: m.id, label: m.name }))]} hint="Missing? Add it under Manufacturers first." />
        <SelectField label="Category" value={form.categoryId} onChange={(categoryId) => setForm({ ...form, categoryId })} options={[{ value: "", label: "Choose…" }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} />
        <SelectField label="First language" value={form.locale} onChange={(locale) => setForm({ ...form, locale })} options={(data?.locales ?? ["nl", "en"]).map((l) => ({ value: l, label: l.toUpperCase() }))} />
        <TextField label="Product name" value={form.name} required onChange={(name) => setForm({ ...form, name, slug: slugify(name) })} max={160} />
        <TextField label="Address (slug)" value={form.slug} required onChange={(slug) => setForm({ ...form, slug })} />
        <p className="muted small">New products start as a draft that needs verification.</p>
      </Dialog>

      <Dialog open={importing} onClose={() => setImporting(false)} title="Import products from CSV" wide footer={<>
        <button className="btn btn-secondary" onClick={() => setImporting(false)}>Cancel</button>
        <button className="btn btn-secondary" disabled={!csv} onClick={() => runImport(true)}>Check file</button>
        <button className="btn btn-primary" disabled={!plan || plan.summary.errors > 0} onClick={() => runImport(false)}>Import</button>
      </>}>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <p className="muted small">Use the columns of <a href="/api/admin/products/export/csv">Export CSV</a>. Rows are matched on SKU. New products are created as drafts that need verification; live translations are never overwritten.</p>
        <div className="field">
          <label htmlFor="csvfile">CSV file</label>
          <input id="csvfile" type="file" accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files?.[0]; if (file) { setCsv(await file.text()); setPlan(null); } }} />
        </div>
        {plan ? (
          <>
            <Alert tone={plan.summary.errors ? "danger" : "success"}>{plan.summary.create} to create · {plan.summary.update} to update · {plan.summary.errors} with errors</Alert>
            <div className="table-wrap" style={{ maxHeight: 280 }} tabIndex={0} role="region" aria-label="CSV import plan (scrollable)">
              <table className="data"><thead><tr><th>Row</th><th>SKU</th><th>Action</th></tr></thead>
                <tbody>{plan.plan.map((p) => <tr key={p.row}><td>{p.row}</td><td className="mono">{p.sku}</td><td>{p.action === "error" ? <span className="badge badge-danger">{p.error}</span> : p.action}</td></tr>)}</tbody>
              </table>
            </div>
          </>
        ) : null}
      </Dialog>
    </>
  );
}

export default function ProductsPage() {
  return <Suspense><ProductsInner /></Suspense>;
}
