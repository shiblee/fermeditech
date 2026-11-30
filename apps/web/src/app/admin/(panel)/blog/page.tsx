"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, Empty, fmtDate, Pagination, SelectField, SkeletonRows, StatusBadge, TextField } from "@/components/admin/ui";
import { Icon } from "@/components/Icon";
import { BLOG_CATEGORY_LABEL } from "@/components/admin/blog-labels";

interface Row { id: string; title: string; categoryKey: string; requiresMedicalReview: boolean; isFeatured: boolean; updatedAt: string; translations: Record<string, { status: string; live: boolean; reviewed: boolean } | null> }

export default function BlogAdmin() {
  const can = useCan();
  const [f, setF] = useState({ q: "", category: "", review: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number; locales: string[] } | null>(null);
  const [error, setError] = useState("");
  const [create, setCreate] = useState<{ title: string; categoryKey: string; requiresMedicalReview: boolean } | null>(null);
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/blog?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  return (
    <>
      <div className="page-header">
        <div><h1>Knowledge centre</h1><p>Articles per language. Medical articles need a reviewer&apos;s approval before they go live.</p></div>
        {can("blog.create") ? <button className="btn btn-primary" onClick={() => setCreate({ title: "", categoryKey: "KNOWLEDGE", requiresMedicalReview: true })}><Icon name="plus" />New article</button> : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="toolbar">
        <input type="search" aria-label="Search articles" placeholder="Title…" value={f.q} onChange={(e) => { setF({ ...f, q: e.target.value }); setPage(1); }} />
        <select aria-label="Category" value={f.category} onChange={(e) => { setF({ ...f, category: e.target.value }); setPage(1); }}><option value="">All categories</option>{Object.entries(BLOG_CATEGORY_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <label className="check"><input type="checkbox" checked={f.review === "pending"} onChange={(e) => setF({ ...f, review: e.target.checked ? "pending" : "" })} />Waiting for medical review</label>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="book" title="No articles yet" /></div> : (
        <>
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Article</th><th>Category</th>{data.locales.map((l) => <th key={l}>{l.toUpperCase()}</th>)}<th>Updated</th></tr></thead>
            <tbody>{data.items.map((p) => (
              <tr key={p.id}>
                <td><a href={`/admin/blog/${p.id}`} style={{ fontWeight: 600 }}>{p.title || "Untitled"}</a>{p.requiresMedicalReview ? <div><span className="badge badge-info"><Icon name="shield" />medical review</span></div> : null}</td>
                <td className="small">{BLOG_CATEGORY_LABEL[p.categoryKey]}{p.isFeatured ? " · featured" : ""}</td>
                {data.locales.map((l) => <td key={l}>{p.translations[l] ? <><StatusBadge status={p.translations[l]!.status} />{p.requiresMedicalReview && !p.translations[l]!.reviewed ? <div className="small muted">not reviewed</div> : null}</> : <span className="badge badge-missing">Missing</span>}</td>)}
                <td className="small muted">{fmtDate(p.updatedAt)}</td>
              </tr>
            ))}</tbody>
          </table></div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
      <Dialog open={Boolean(create)} onClose={() => setCreate(null)} title="New article"
        footer={<><button className="btn btn-secondary" onClick={() => setCreate(null)}>Cancel</button><button className="btn btn-primary" disabled={!create?.title.trim()} onClick={async () => {
          try { const r = await api<{ id: string }>("/admin/blog", { body: { ...create, locale: "nl" } }); location.href = `/admin/blog/${r.id}`; } catch (e) { setError(errorText(e)); setCreate(null); }
        }}>Create draft</button></>}>
        {create ? (
          <>
            <TextField label="Title (Dutch)" value={create.title} onChange={(title) => setCreate({ ...create, title })} max={160} />
            <SelectField label="Category" value={create.categoryKey} onChange={(categoryKey) => setCreate({ ...create, categoryKey })} options={Object.entries(BLOG_CATEGORY_LABEL).map(([value, label]) => ({ value, label }))} />
            <Checkbox label="Medical, safety or regulatory content (needs a Medical Content Reviewer)" checked={create.requiresMedicalReview} onChange={(requiresMedicalReview) => setCreate({ ...create, requiresMedicalReview })} />
          </>
        ) : null}
      </Dialog>
    </>
  );
}
