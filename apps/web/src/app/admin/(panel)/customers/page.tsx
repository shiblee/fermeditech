"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Dialog, Empty, Pagination, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { Icon } from "@/components/Icon";

interface Row { id: string; name: string; email: string; phone: string | null; city: string | null; account: string; lastLoginAt: string | null; organizations: { id: string; name: string }[]; devices: number; inquiries: number; createdAt: string }
const ACCOUNT: Record<string, [string, string]> = { ACTIVE: ["Portal", "success"], UNVERIFIED: ["Unverified", "warning"], NONE: ["No account", "neutral"] };

export default function Customers() {
  const can = useCan();
  const toast = useToast();
  const [f, setF] = useState({ q: "", account: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number } | null>(null);
  const [error, setError] = useState("");
  const [create, setCreate] = useState<{ name: string; email: string; phone: string } | null>(null);
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/admin/customers?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };
  return (
    <>
      <div className="page-header">
        <div><h1>Customers</h1><p>One record per e-mail address, from forms, the portal and staff entries.</p></div>
        {can("customers.create") ? <button className="btn btn-primary" onClick={() => setCreate({ name: "", email: "", phone: "" })}><Icon name="plus" />New customer</button> : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="toolbar">
        <input type="search" aria-label="Search customers" placeholder="Name, e-mail, phone, city…" value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
        <select aria-label="Portal account" value={f.account} onChange={(e) => setFilter({ account: e.target.value })}><option value="">Any account status</option><option value="yes">Has portal account</option><option value="no">No portal account</option></select>
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="users" title="No customers" /></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Customer</th><th>Organizations</th><th>Portal</th><th>Devices</th><th>Inquiries</th><th>Since</th></tr></thead>
              <tbody>
                {data.items.map((c) => (
                  <tr key={c.id}>
                    <td><a href={`/admin/customers/${c.id}`} style={{ fontWeight: 600 }}>{c.name}</a><div className="muted small">{c.email}{c.phone ? ` · ${c.phone}` : ""}</div></td>
                    <td className="small">{c.organizations.map((o) => o.name).join(", ") || <span className="muted">—</span>}</td>
                    <td><span className={`badge badge-${ACCOUNT[c.account]![1]}`}>{ACCOUNT[c.account]![0]}</span></td>
                    <td>{c.devices}</td><td>{c.inquiries}</td>
                    <td className="small muted">{new Date(c.createdAt).toLocaleDateString("en-GB")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
      <Dialog open={Boolean(create)} onClose={() => setCreate(null)} title="New customer"
        footer={<><button className="btn btn-secondary" onClick={() => setCreate(null)}>Cancel</button><button className="btn btn-primary" disabled={!create?.name || !create?.email} onClick={async () => {
          try { const r = await api<{ id: string }>("/admin/customers", { body: create }); toast("Customer created"); location.href = `/admin/customers/${r.id}`; } catch (e) { toast(errorText(e), true); }
        }}>Create</button></>}>
        {create ? (
          <>
            <TextField label="Name" value={create.name} onChange={(name) => setCreate({ ...create, name })} required />
            <TextField label="E-mail" type="email" value={create.email} onChange={(email) => setCreate({ ...create, email })} required />
            <TextField label="Phone" value={create.phone} onChange={(phone) => setCreate({ ...create, phone })} />
          </>
        ) : null}
      </Dialog>
    </>
  );
}
