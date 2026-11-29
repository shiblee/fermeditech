"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { useCan, useMe } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, fmtDate, Pagination, SkeletonRows, TextField, useToast } from "@/components/admin/ui";

interface U { id: string; email: string; firstName: string; lastName: string; isActive: boolean; mfaEnabledAt: string | null; lastLoginAt: string | null; roles: { key: string; name: string }[] }
interface Role { key: string; name: string; description: string | null }

export default function UsersPage() {
  const can = useCan();
  const me = useMe();
  const toast = useToast();
  const [data, setData] = useState<{ items: U[]; total: number; pageCount: number } | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<(Partial<U> & { roleKeys: string[]; password?: string; resetMfa?: boolean }) | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page), ...(q ? { q } : {}) });
    api(`/admin/users?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [page, q]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);
  useEffect(() => {
    if (can("roles.view")) api<{ items: (Role & { key: string })[] }>("/admin/roles").then((r) => setRoles(r.items.filter((x) => !["customer", "org_admin", "org_staff"].includes(x.key))));
  }, [can]);

  const save = async () => {
    if (!edit) return;
    setError("");
    try {
      if (edit.id) {
        await api(`/admin/users/${edit.id}`, { method: "PUT", body: { isActive: edit.isActive, roles: edit.roleKeys, resetMfa: Boolean(edit.resetMfa) } });
      } else {
        await api("/admin/users", { body: { email: edit.email, firstName: edit.firstName, lastName: edit.lastName, password: edit.password, roles: edit.roleKeys } });
      }
      toast("User saved");
      setEdit(null);
      load();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const toggleRole = (key: string) => setEdit((e) => e && { ...e, roleKeys: e.roleKeys.includes(key) ? e.roleKeys.filter((k) => k !== key) : [...e.roleKeys, key] });

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Admin users</h1>
          <p>Staff accounts. Every staff member must set up two-factor authentication at first sign-in.</p>
        </div>
        {can("users.create") ? <button className="btn btn-primary" onClick={() => { setError(""); setEdit({ email: "", firstName: "", lastName: "", password: "", roleKeys: [], isActive: true }); }}>New user</button> : null}
      </div>
      <div className="toolbar">
        <input type="search" aria-label="Search users" placeholder="Search e-mail or name…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />
      </div>
      {!data ? <SkeletonRows /> : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th scope="col">Name</th><th scope="col">Roles</th><th scope="col">2FA</th><th scope="col">Last sign-in</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {data.items.map((u) => (
                  <tr key={u.id}>
                    <td><strong>{u.firstName} {u.lastName}</strong>{u.id === me.user!.id ? " (you)" : ""}<div className="muted small">{u.email}</div></td>
                    <td className="small">{u.roles.map((r) => r.name).join(", ")}</td>
                    <td>{u.mfaEnabledAt ? <span className="badge badge-success">On</span> : <span className="badge badge-warning">Not set up</span>}</td>
                    <td className="small muted">{fmtDate(u.lastLoginAt)}</td>
                    <td>{u.isActive ? <span className="badge badge-success">Active</span> : <span className="badge badge-neutral">Disabled</span>}</td>
                    <td>{can("users.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => { setError(""); setEdit({ ...u, roleKeys: u.roles.map((r) => r.key) }); }}>Edit</button> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={page} pageCount={data.pageCount} total={data.total} onPage={setPage} />
        </>
      )}
      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? `Edit ${edit.firstName} ${edit.lastName}` : "New admin user"} wide footer={<>
        <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={!edit?.roleKeys.length} onClick={save}>Save</button>
      </>}>
        {edit ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            {!edit.id ? (
              <div className="grid grid-2">
                <TextField label="First name" value={edit.firstName ?? ""} onChange={(firstName) => setEdit({ ...edit, firstName })} required />
                <TextField label="Last name" value={edit.lastName ?? ""} onChange={(lastName) => setEdit({ ...edit, lastName })} required />
                <TextField label="E-mail" type="email" value={edit.email ?? ""} onChange={(email) => setEdit({ ...edit, email })} required />
                <TextField label="Initial password" type="password" value={edit.password ?? ""} onChange={(password) => setEdit({ ...edit, password })} hint="At least 12 characters with letters and a number. Share it securely; the user can change it after signing in." required />
              </div>
            ) : (
              <>
                <Checkbox label="Account active" checked={Boolean(edit.isActive)} onChange={(isActive) => setEdit({ ...edit, isActive })} hint="Disabling signs the user out everywhere." />
                <Checkbox label="Reset two-factor authentication" checked={Boolean(edit.resetMfa)} onChange={(resetMfa) => setEdit({ ...edit, resetMfa })} hint="For a lost phone: the user sets up 2FA again at next sign-in." />
              </>
            )}
            <fieldset style={{ border: 0, padding: 0, margin: "16px 0 0" }}>
              <legend style={{ fontWeight: 700, marginBottom: 8 }}>Roles</legend>
              <div className="grid grid-2">
                {roles.map((r) => (
                  <Checkbox key={r.key} label={r.name} checked={edit.roleKeys.includes(r.key)} onChange={() => toggleRole(r.key)} hint={r.description ?? undefined} disabled={r.key === "super_admin" && !me.roles.includes("super_admin")} />
                ))}
              </div>
            </fieldset>
          </>
        ) : null}
      </Dialog>
    </>
  );
}
