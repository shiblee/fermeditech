"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Dialog, Empty, Pagination, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { ORG_TYPE_LABEL } from "@/components/admin/device-labels";
import { Icon } from "@/components/Icon";

interface Row { id: string; name: string; type: string; kvkNumber: string | null; isActive: boolean; members: number; devices: number; locations: number }

export default function Organizations() {
  const can = useCan();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number } | null>(null);
  const [error, setError] = useState("");
  const [create, setCreate] = useState<{ name: string; type: string; kvkNumber: string; email: string; phone: string } | null>(null);
  const load = useCallback(() => api(`/admin/organizations?page=${page}${q ? `&q=${encodeURIComponent(q)}` : ""}`).then(setData).catch((e) => setError(errorText(e))), [q, page]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  return (
    <>
      <div className="page-header">
        <div><h1>Organizations</h1><p>Care organizations with portal users, locations, departments and devices.</p></div>
        {can("organizations.create") ? <button className="btn btn-primary" onClick={() => setCreate({ name: "", type: "NURSING_HOME", kvkNumber: "", email: "", phone: "" })}><Icon name="plus" />New organization</button> : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="toolbar"><input type="search" aria-label="Search organizations" placeholder="Name, KvK number, e-mail…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="building" title="No organizations">Create one, then invite its administrator.</Empty></div> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Organization</th><th>Type</th><th>KvK</th><th>Users</th><th>Locations</th><th>Devices</th></tr></thead>
              <tbody>{data.items.map((o) => (
                <tr key={o.id}>
                  <td><a href={`/admin/organizations/${o.id}`} style={{ fontWeight: 600 }}>{o.name}</a>{!o.isActive ? <> <span className="badge badge-neutral">inactive</span></> : null}</td>
                  <td className="small">{ORG_TYPE_LABEL[o.type] ?? o.type}</td><td className="mono">{o.kvkNumber ?? "—"}</td><td>{o.members}</td><td>{o.locations}</td><td>{o.devices}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
      <Dialog open={Boolean(create)} onClose={() => setCreate(null)} title="New organization"
        footer={<><button className="btn btn-secondary" onClick={() => setCreate(null)}>Cancel</button><button className="btn btn-primary" disabled={!create?.name} onClick={async () => {
          try { const r = await api<{ id: string }>("/admin/organizations", { body: create }); toast("Organization created"); location.href = `/admin/organizations/${r.id}`; } catch (e) { toast(errorText(e), true); }
        }}>Create</button></>}>
        {create ? (
          <>
            <TextField label="Name" value={create.name} onChange={(name) => setCreate({ ...create, name })} required />
            <SelectField label="Type" value={create.type} onChange={(type) => setCreate({ ...create, type })} options={Object.entries(ORG_TYPE_LABEL).map(([value, label]) => ({ value, label }))} />
            <div className="grid grid-2" style={{ gap: "0 16px" }}>
              <TextField label="KvK number" value={create.kvkNumber} onChange={(kvkNumber) => setCreate({ ...create, kvkNumber })} />
              <TextField label="Phone" value={create.phone} onChange={(phone) => setCreate({ ...create, phone })} />
            </div>
            <TextField label="General e-mail" type="email" value={create.email} onChange={(email) => setCreate({ ...create, email })} />
          </>
        ) : null}
      </Dialog>
    </>
  );
}
