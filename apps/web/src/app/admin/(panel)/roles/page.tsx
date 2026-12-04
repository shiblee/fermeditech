"use client";
import { Fragment, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, SkeletonRows, useToast } from "@/components/admin/ui";

interface Role { id: string; key: string; name: string; description: string | null; userCount: number; permissions: string[] }
interface Data { modules: string[]; actions: string[]; items: Role[] }

export default function RolesPage() {
  const can = useCan();
  const toast = useToast();
  const [data, setData] = useState<Data | null>(null);
  const [roleId, setRoleId] = useState("");
  const [perms, setPerms] = useState<Set<string>>(new Set());
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");

  const load = async (keep?: string) => {
    const d = await api<Data>("/admin/roles");
    setData(d);
    const r = d.items.find((x) => x.id === keep) ?? d.items[0]!;
    setRoleId(r.id);
    setPerms(new Set(r.permissions));
    setDirty(false);
  };
  useEffect(() => {
    load().catch((e) => setError(errorText(e)));
  }, []);

  if (!data) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows />;
  const role = data.items.find((r) => r.id === roleId)!;
  const editable = can("roles.manage") && role.key !== "super_admin";
  const choose = (id: string) => {
    if (dirty && !confirm("Discard unsaved changes?")) return;
    const r = data.items.find((x) => x.id === id)!;
    setRoleId(id);
    setPerms(new Set(r.permissions));
    setDirty(false);
  };
  const toggle = (key: string) => {
    const next = new Set(perms);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setPerms(next);
    setDirty(true);
  };
  const save = async () => {
    try {
      await api(`/admin/roles/${roleId}`, { method: "PUT", body: { permissions: [...perms] } });
      toast(`${role.name} updated`);
      await load(roleId);
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Roles &amp; permissions</h1>
          <p>Permissions are enforced by the API for every request, not only by hiding buttons.</p>
        </div>
        {editable ? <button className="btn btn-primary" disabled={!dirty} onClick={save}>{dirty ? "Save permissions" : "Saved"}</button> : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="toolbar">
        <label htmlFor="role" style={{ fontWeight: 600 }}>Role</label>
        <select id="role" value={roleId} onChange={(e) => choose(e.target.value)} style={{ maxWidth: 360 }}>
          {data.items.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.userCount} user{r.userCount === 1 ? "" : "s"})</option>)}
        </select>
        <span className="muted small">{role.description}</span>
      </div>
      {role.key === "super_admin" ? <Alert tone="info">The Super Administrator always has every permission.</Alert> : null}
      <div className="table-wrap" style={{ maxHeight: "70vh" }} tabIndex={0} role="region" aria-label="Permissions per role (scrollable)">
        <table className="data matrix">
          <thead>
            <tr>
              <th scope="col">Module</th>
              {data.actions.map((a) => <th key={a} scope="col">{a}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.modules.map((m) => (
              <Fragment key={m}>
                <tr>
                  <th scope="row" style={{ textTransform: "none", fontSize: ".9rem", color: "var(--color-text)", background: "#fff", position: "sticky", left: 0 }}>{m.replace(/_/g, " ")}</th>
                  {data.actions.map((a) => {
                    const key = `${m}.${a}`;
                    return (
                      <td key={a}>
                        <input type="checkbox" aria-label={`${m} ${a}`} checked={perms.has(key)} disabled={!editable} onChange={() => toggle(key)} />
                      </td>
                    );
                  })}
                </tr>
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
