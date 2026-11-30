"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, Empty, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { Icon } from "@/components/Icon";

interface Tech { id: string; name: string; email: string; phone: string | null; region: string | null; skills: string[]; isActive: boolean; openJobs: number }

export default function Technicians() {
  const can = useCan();
  const toast = useToast();
  const [data, setData] = useState<{ items: Tech[]; eligibleStaff: { id: string; firstName: string; lastName: string; email: string }[] } | null>(null);
  const [error, setError] = useState("");
  const [edit, setEdit] = useState<{ id?: string; userId: string; region: string; skills: string; isActive: boolean } | null>(null);
  const load = useCallback(() => api("/admin/technicians").then(setData).catch((e) => setError(errorText(e))), []);
  useEffect(() => { void load(); }, [load]);
  return (
    <>
      <div className="page-header">
        <div><h1>Technicians</h1><p>Staff who carry out service work. Technicians without planning rights only see the jobs assigned to them.</p></div>
        {can("technicians.create") && data?.eligibleStaff.length ? <button className="btn btn-primary" onClick={() => setEdit({ userId: data.eligibleStaff[0]!.id, region: "", skills: "", isActive: true })}><Icon name="plus" />Add technician</button> : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {data && !data.items.length && !data.eligibleStaff.length ? <Alert tone="info">Create an admin user with the “Service Technician” role first (Administration → Admin users).</Alert> : null}
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="wrench" title="No technicians yet" /></div> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Name</th><th>Region</th><th>Certifications / skills</th><th>Open jobs</th><th>Status</th><th /></tr></thead>
            <tbody>{data.items.map((t) => (
              <tr key={t.id}>
                <td><strong>{t.name}</strong><div className="small muted">{t.email}{t.phone ? ` · ${t.phone}` : ""}</div></td>
                <td className="small">{t.region ?? "—"}</td>
                <td className="small">{t.skills.join(", ") || "—"}</td>
                <td><a href={`/admin/service?technician=${t.id}`}>{t.openJobs}</a></td>
                <td><span className={`badge badge-${t.isActive ? "success" : "neutral"}`}>{t.isActive ? "active" : "inactive"}</span></td>
                <td>{can("technicians.edit") ? <button className="btn btn-ghost btn-sm" onClick={() => setEdit({ id: t.id, userId: "", region: t.region ?? "", skills: t.skills.join(", "), isActive: t.isActive })}>Edit</button> : null}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? "Edit technician" : "Add technician"}
        footer={<><button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-primary" onClick={async () => {
          const body = { region: edit!.region, skills: edit!.skills.split(",").map((s) => s.trim()).filter(Boolean), isActive: edit!.isActive };
          try {
            if (edit!.id) await api(`/admin/technicians/${edit!.id}`, { method: "PUT", body });
            else await api("/admin/technicians", { body: { ...body, userId: edit!.userId } });
            toast("Saved"); setEdit(null); void load();
          } catch (e) { toast(errorText(e), true); }
        }}>Save</button></>}>
        {edit && !edit.id ? <SelectField label="Staff member" value={edit.userId} onChange={(userId) => setEdit({ ...edit, userId })} options={(data?.eligibleStaff ?? []).map((s) => ({ value: s.id, label: `${s.firstName} ${s.lastName} (${s.email})` }))} /> : null}
        {edit ? (
          <>
            <TextField label="Region" value={edit.region} onChange={(region) => setEdit({ ...edit, region })} placeholder="e.g. Flevoland, Noord-Holland" />
            <TextField label="Certifications / skills (comma-separated)" value={edit.skills} onChange={(skills) => setEdit({ ...edit, skills })} hint="Only list manufacturer certifications the client has verified." />
            <Checkbox label="Active" checked={edit.isActive} onChange={(isActive) => setEdit({ ...edit, isActive })} />
          </>
        ) : null}
      </Dialog>
    </>
  );
}
