"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Dialog, Empty, fmtDate, Pagination, SelectField, SkeletonRows, StatusBadge, TextField, useToast } from "@/components/admin/ui";
import { slugify } from "@fermeditech/shared";

interface Row {
  id: string;
  systemKey: string | null;
  template: string;
  updatedAt: string;
  translations: Record<string, { title: string; slug: string; status: string; updatedAt: string; completeness: number } | null>;
}

const TEMPLATES = [
  { value: "default", label: "Standard page" },
  { value: "service", label: "Service page" },
  { value: "landing", label: "Landing page" },
  { value: "legal", label: "Legal page (review required, no language fallback)" },
  { value: "medical", label: "Medical / regulatory page (review required)" },
];

function PagesInner() {
  const can = useCan();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [status, setStatus] = useState(params.get("status") ?? "");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number; locales: string[] } | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ title: "", slug: "", template: "default", locale: "nl" });
  const [slugTouched, setSlugTouched] = useState(false);

  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page), pageSize: "25", ...(q ? { q } : {}), ...(status ? { status } : {}) });
    api(`/admin/pages?${qs}`).then(setData).catch((e) => toast(errorText(e), true));
  }, [page, q, status, toast]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const create = async () => {
    try {
      const r = await api<{ id: string }>("/admin/pages", { body: form });
      router.push(`/admin/pages/${r.id}`);
    } catch (e) {
      toast(errorText(e), true);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Pages &amp; homepage</h1>
          <p>Every language version is edited, reviewed and published independently.</p>
        </div>
        {can("pages.create") ? <button className="btn btn-primary" onClick={() => setCreating(true)}>New page</button> : null}
      </div>
      <div className="toolbar">
        <input type="search" placeholder="Search title or address…" aria-label="Search pages" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
        <select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          <option value="PUBLISHED">Published</option>
          <option value="DRAFT">Draft</option>
          <option value="IN_REVIEW">In review</option>
          <option value="SCHEDULED">Scheduled</option>
        </select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty title="No pages found">Try another search or filter.</Empty></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th scope="col">Page</th>
                  <th scope="col">Type</th>
                  {data.locales.map((l) => <th key={l} scope="col">{l.toUpperCase()}</th>)}
                  <th scope="col">Updated</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((p) => {
                  const first = p.translations.nl ?? Object.values(p.translations).find(Boolean);
                  return (
                    <tr key={p.id}>
                      <td>
                        <a href={`/admin/pages/${p.id}`} style={{ fontWeight: 600 }}>{p.systemKey === "home" ? "Homepage" : first?.title ?? "(untitled)"}</a>
                        {p.systemKey ? <span className="badge badge-info" style={{ marginLeft: 8 }}>System</span> : null}
                        <div className="muted small mono">/{first?.slug ?? ""}</div>
                      </td>
                      <td className="small">{TEMPLATES.find((t) => t.value === p.template)?.label.split(" (")[0] ?? p.template}</td>
                      {data.locales.map((l) => {
                        const t = p.translations[l];
                        return (
                          <td key={l}>
                            <StatusBadge status={t?.status} />
                            {t ? <div className="muted small" style={{ marginTop: 4 }}>{t.completeness}% complete</div> : null}
                          </td>
                        );
                      })}
                      <td className="small muted">{fmtDate(p.updatedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}

      <Dialog
        open={creating}
        onClose={() => setCreating(false)}
        title="New page"
        footer={<>
          <button className="btn btn-secondary" onClick={() => setCreating(false)}>Cancel</button>
          <button className="btn btn-primary" disabled={!form.title || !form.slug} onClick={create}>Create draft</button>
        </>}
      >
        <SelectField label="First language" value={form.locale} onChange={(locale) => setForm({ ...form, locale })} options={(data?.locales ?? ["nl", "en"]).map((l) => ({ value: l, label: l.toUpperCase() }))} hint="Add the other language versions in the editor." />
        <TextField label="Title" value={form.title} required onChange={(title) => setForm({ ...form, title, slug: slugTouched ? form.slug : slugify(title) })} max={160} />
        <TextField label="Address (slug)" value={form.slug} required onChange={(slug) => { setSlugTouched(true); setForm({ ...form, slug }); }} hint={`Page will be at /${form.locale}/${form.slug || "…"}`} />
        <SelectField label="Page type" value={form.template} onChange={(template) => setForm({ ...form, template })} options={TEMPLATES} />
      </Dialog>
    </>
  );
}

export default function PagesListPage() {
  return <Suspense><PagesInner /></Suspense>;
}
