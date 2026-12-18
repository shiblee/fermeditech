"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { AVAIL_LABEL } from "@/components/admin/catalogue-constants";
import { Alert, Dialog, Empty, MultiSelect, Pagination, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { SortTh, sortRows, useSort } from "@/components/admin/sort";

interface Row {
  id: string; manufacturer: string; category: string; modelNumber: string | null; sku: string | null; availability: string;
  saleEnabled: boolean; rentalEnabled: boolean; isFeatured: boolean; isCatalogueListed: boolean; isActive: boolean;
  documents: number; units: number; image: string | null;
  translations: Record<string, { name: string } | null>;
}
interface Opt { id: string; name: string; isActive?: boolean }
type Filter = "categoryId" | "manufacturerId" | "active" | "listing";


function ProductsInner() {
  const can = useCan();
  const toast = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [f, setF] = useState<Record<Filter, string[]>>({ categoryId: [], manufacturerId: sp.getAll("manufacturerId"), active: sp.get("active") ? [sp.get("active")!] : [], listing: [] }); // ?manufacturerId=… from Manufacturers
  const [page, setPage] = useState(1);
  const s = useSort(null, () => setPage(1));
  const planSort = useSort();
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number; locales: string[]; facets: Record<Filter, Record<string, number>> } | null>(null);
  const [cats, setCats] = useState<Opt[]>([]);
  const [makers, setMakers] = useState<Opt[]>([]);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ manufacturerId: "", categoryId: "", locale: "nl", name: "" });
  const [importing, setImporting] = useState(false);
  const [csv, setCsv] = useState("");
  const [plan, setPlan] = useState<{ plan: { row: number; sku: string; action: string; error?: string }[]; summary: { create: number; update: number; errors: number } } | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page), pageSize: "25" });
    if (s.param) qs.set("sort", s.param);
    if (q) qs.set("q", q);
    for (const [k, v] of Object.entries(f)) if (v.length) qs.set(k, v.join(","));
    api(`/admin/products?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [q, f, page, s.param]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    api<{ items: { id: string; translations: Record<string, { name: string }> }[] }>("/admin/categories").then((r) => setCats(r.items.map((c) => ({ id: c.id, name: c.translations.nl?.name ?? Object.values(c.translations)[0]?.name ?? "?" }))));
    api<{ items: Opt[] }>("/admin/manufacturers").then((r) => setMakers(r.items));
  }, []);

  const setFilter = (k: Filter, v: string[]) => { setF({ ...f, [k]: v }); setPage(1); };
  /** Options with the number of products each one matches (given the other filters). */
  const counted = (k: Filter, opts: { value: string; label: string }[]) => opts.map((o) => ({ ...o, count: data?.facets[k][o.value] ?? 0 }));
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

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Products</h1>
        </div>
        <div className="btn-row">
          {can("products.import") ? <button className="btn btn-secondary" onClick={() => { setImporting(true); setPlan(null); setError(""); }}>Import CSV</button> : null}
          {can("products.create") ? <button className="btn btn-primary" onClick={() => { setError(""); setCreating(true); }}>New product</button> : null}
        </div>
      </div>
      {error && !creating && !importing ? <Alert tone="danger">{error}</Alert> : null}

      <div className="toolbar">
        <input type="search" placeholder="Name, model, SKU or manufacturer…" aria-label="Search products" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <MultiSelect label="Category" allLabel="All categories" value={f.categoryId} onChange={(v) => setFilter("categoryId", v)} options={counted("categoryId", cats.map((c) => ({ value: c.id, label: c.name })))} />
        <MultiSelect label="Manufacturer" allLabel="All manufacturers" value={f.manufacturerId} onChange={(v) => setFilter("manufacturerId", v)} options={counted("manufacturerId", makers.map((m) => ({ value: m.id, label: m.name })))} />
        <MultiSelect label="Status" allLabel="Active and inactive" keepOrder value={f.active} onChange={(v) => setFilter("active", v)} options={counted("active", [{ value: "1", label: "Active" }, { value: "0", label: "Inactive" }])} />
        <MultiSelect label="Listing" allLabel="Catalogue + repair-only" keepOrder value={f.listing} onChange={(v) => setFilter("listing", v)} options={counted("listing", [{ value: "catalogue", label: "Catalogue" }, { value: "service", label: "Repair-only (supported equipment)" }])} />
      </div>

      {!data ? <SkeletonRows /> : all.length === 0 ? <div className="card"><Empty title="No products found">Change the filters or create a product.</Empty></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <SortTh s={s} k="name" scope="col">Product</SortTh>
                  <SortTh s={s} k="category" scope="col">Category</SortTh>
                  <SortTh s={s} k="availability" scope="col">Availability</SortTh>
                  <SortTh s={s} k="offered" scope="col">Offered for</SortTh>
                  <SortTh s={s} k="status" scope="col">Status</SortTh>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {all.map((p) => {
                  const name = p.translations.nl?.name ?? Object.values(p.translations).find(Boolean)?.name ?? "(untitled)";
                  return (
                    <tr key={p.id}>
                      <td>
                        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                          <span className="media-thumb" style={{ width: 56, height: 42, borderRadius: 6, flex: "none" }}>{p.image ? <img src={p.image} alt="" /> : null}</span>
                          <span>
                            <span style={{ fontWeight: 600 }}>{name}</span>
                            {p.isFeatured ? <span className="badge badge-info" style={{ marginLeft: 6 }}>Featured</span> : null}
                            <div className="muted small">{p.manufacturer}{p.modelNumber ? ` · ${p.modelNumber}` : ""}{p.sku ? ` · ${p.sku}` : ""}{!p.isCatalogueListed ? " · repair-only" : ""}</div>
                            {can("inventory.view") ? <a className="small" href={`/admin/products/${p.id}/units`}>Units, assignments &amp; history{p.units ? ` (${p.units})` : ""}</a> : null}
                          </span>
                        </div>
                      </td>
                      <td className="small">{p.category}</td>
                      <td className="small">{AVAIL_LABEL[p.availability]}</td>
                      <td className="small">{[p.saleEnabled ? "Sale" : "", p.rentalEnabled ? "Rental" : ""].filter(Boolean).join(" · ") || <span className="muted">—</span>}</td>
                      <td>{p.isActive ? <span className="badge badge-success">Active</span> : <span className="badge badge-neutral">Inactive</span>}</td>
                      <td style={{ textAlign: "right" }}><a className="btn btn-secondary btn-sm" href={`/admin/products/${p.id}`}>View details</a></td>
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
        <button className="btn btn-primary" disabled={!form.manufacturerId || !form.categoryId || !form.name} onClick={create}>Create product</button>
      </>}>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <SelectField label="Manufacturer" value={form.manufacturerId} onChange={(manufacturerId) => setForm({ ...form, manufacturerId })} options={[{ value: "", label: "Choose…" }, ...makers.filter((m) => m.isActive !== false).map((m) => ({ value: m.id, label: m.name }))]} hint="Only active manufacturers are listed. Missing? Add or activate it under Manufacturers." />
        <SelectField label="Category" value={form.categoryId} onChange={(categoryId) => setForm({ ...form, categoryId })} options={[{ value: "", label: "Choose…" }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} />
        <SelectField label="First language" value={form.locale} onChange={(locale) => setForm({ ...form, locale })} options={(data?.locales ?? ["nl", "en"]).map((l) => ({ value: l, label: l.toUpperCase() }))} />
        <TextField label="Product name" value={form.name} required onChange={(name) => setForm({ ...form, name })} max={160} />
        <p className="muted small">New products start inactive. Activate them to show them on the website.</p>
      </Dialog>

      <Dialog open={importing} onClose={() => setImporting(false)} title="Import products from CSV" wide footer={<>
        <button className="btn btn-secondary" onClick={() => setImporting(false)}>Cancel</button>
        <button className="btn btn-secondary" disabled={!csv} onClick={() => runImport(true)}>Check file</button>
        <button className="btn btn-primary" disabled={!plan || plan.summary.errors > 0} onClick={() => runImport(false)}>Import</button>
      </>}>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <div className="field">
          <label htmlFor="csvfile">CSV file</label>
          <input id="csvfile" type="file" accept=".csv,text/csv" onChange={async (e) => { const file = e.target.files?.[0]; if (file) { setCsv(await file.text()); setPlan(null); } }} />
        </div>
        {plan ? (
          <>
            <Alert tone={plan.summary.errors ? "danger" : "success"}>{plan.summary.create} to create · {plan.summary.update} to update · {plan.summary.errors} with errors</Alert>
            <div className="table-wrap" style={{ maxHeight: 280 }} tabIndex={0} role="region" aria-label="CSV import plan (scrollable)">
              <table className="data"><thead><tr><SortTh s={planSort} k="row">Row</SortTh><SortTh s={planSort} k="sku">SKU</SortTh><SortTh s={planSort} k="action">Action</SortTh></tr></thead>
                <tbody>{sortRows(plan.plan, planSort.sort, { row: (p) => p.row, sku: (p) => p.sku, action: (p) => (p.action === "error" ? p.error : p.action) }).map((p) => <tr key={p.row}><td>{p.row}</td><td className="mono">{p.sku}</td><td>{p.action === "error" ? <span className="badge badge-danger">{p.error}</span> : p.action}</td></tr>)}</tbody>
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
