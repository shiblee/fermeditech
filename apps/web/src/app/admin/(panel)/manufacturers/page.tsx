"use client";
// Manufacturers are our partners (D50): products, the logo in the website's partner logos, and a sign-in for the
// manufacturer area at /manufacturer.
import { useEffect, useRef, useState } from "react";
import { passwordProblems } from "@fermeditech/shared";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { PASSWORD_HINT } from "@/lib/password-hint";
import { useCan } from "@/components/admin/AdminShell";
import { Alert, Checkbox, Dialog, fmtDate, SelectField, SkeletonRows, TextField, useToast } from "@/components/admin/ui";
import { SortTh, sortRows, useSort } from "@/components/admin/sort";

interface Account { email: string; canSignIn: boolean; lastLoginAt: string | null }
interface M {
  id?: string; name: string; isActive: boolean; productCount?: number;
  logoId: string | null; logo?: { small: string } | null; showLogo: boolean; account?: Account | null;
}
interface Edit extends M { preview?: string; loginEmail: string; password: string; canSignIn: boolean }

const LOGO_BOX = { display: "grid", placeItems: "center", background: "#fff", border: "1px solid var(--color-border)", borderRadius: 8 } as const;

/** A strong random password that meets the rules (shown once so the admin can pass it on). */
function generatePassword() {
  const sets = ["abcdefghijkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", "!?#-+="];
  const pick = (chars: string) => chars[crypto.getRandomValues(new Uint32Array(1))[0]! % chars.length]!;
  const all = sets.join("");
  const chars = [...sets.map(pick), ...Array.from({ length: 12 }, () => pick(all))];
  for (let i = chars.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0]! % (i + 1); [chars[i], chars[j]] = [chars[j]!, chars[i]!]; }
  return chars.join("");
}

export default function ManufacturersPage() {
  const can = useCan();
  const toast = useToast();
  const [items, setItems] = useState<M[] | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [showPassword, setShowPassword] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const s = useSort();
  const fileInput = useRef<HTMLInputElement>(null);

  const load = () => api<{ items: M[] }>("/admin/manufacturers").then((r) => setItems(r.items));
  useEffect(() => { load().catch((e) => setError(errorText(e))); }, []);

  const open = (m?: M) => {
    setError(""); setFieldErrors({}); setShowPassword(false);
    setEdit(m
      ? { ...m, preview: m.logo?.small, loginEmail: m.account?.email ?? "", password: "", canSignIn: m.account?.canSignIn ?? true }
      : { name: "", isActive: true, logoId: null, showLogo: false, loginEmail: "", password: "", canSignIn: true });
  };
  const isNewAccount = edit ? !edit.account && Boolean(edit.loginEmail.trim()) : false;
  const passwordError = edit?.password && passwordProblems(edit.password).length ? PASSWORD_HINT : "";

  const save = async () => {
    if (!edit) return;
    setError(""); setFieldErrors({});
    const body = {
      name: edit.name, isActive: edit.isActive, logoId: edit.logoId, showLogo: edit.showLogo,
      loginEmail: edit.loginEmail.trim(), password: edit.password, canSignIn: edit.canSignIn,
    };
    try {
      if (edit.id) await api(`/admin/manufacturers/${edit.id}`, { method: "PUT", body });
      else await api("/admin/manufacturers", { body });
      toast("Manufacturer saved");
      setEdit(null);
      load();
    } catch (e) {
      const details = e instanceof ApiError ? (e.details as { path: string; message: string }[] | undefined) : undefined;
      if (details?.length) setFieldErrors(Object.fromEntries(details.map((d) => [d.path, d.message])));
      else setError(errorText(e));
    }
  };
  const upload = async (file: File) => {
    setUploading(true); setError("");
    try {
      const form = new FormData();
      form.append("file", file);
      const m = await api<{ id: string; url: string; variants?: Record<string, string> }>("/admin/media", { form });
      setEdit((e) => e && { ...e, logoId: m.id, preview: m.variants?.["480"] ?? m.url, showLogo: e.logoId ? e.showLogo : true });
      setFieldErrors((f) => ({ ...f, logoId: "" }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Manufacturers</h1>
        </div>
        {can("manufacturers.create") ? <button className="btn btn-primary" onClick={() => open()}>New manufacturer</button> : null}
      </div>
      {error && !edit ? <Alert tone="danger">{error}</Alert> : null}

      {!items ? (error ? null : <SkeletonRows />) : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><SortTh s={s} k="logo">Logo</SortTh><SortTh s={s} k="name">Name</SortTh><SortTh s={s} k="products">Products</SortTh><SortTh s={s} k="status">Status</SortTh><SortTh s={s} k="signin">Sign-in</SortTh><th /></tr></thead>
            <tbody>
              {sortRows(items, s.sort, { logo: (m) => (m.logo ? (m.showLogo ? 2 : 1) : 0), name: (m) => m.name, products: (m) => m.productCount, status: (m) => m.isActive, signin: (m) => m.account?.email }).map((m) => (
                <tr key={m.id}>
                  <td><span style={{ ...LOGO_BOX, width: 120, height: 48 }}>{m.logo ? <img src={m.logo.small} alt="" style={{ maxWidth: 104, maxHeight: 38 }} /> : <span className="muted small">—</span>}</span></td>
                  <td>
                    <strong>{m.name}</strong>
                    <div className="small muted">{m.showLogo && m.logo ? "Logo on website" : "Logo not on website"}</div>
                  </td>
                  <td>{m.productCount ? <a href={`/admin/products?manufacturerId=${m.id}`} title={`Show the products of ${m.name}`}>{m.productCount}</a> : 0}</td>
                  <td>{m.isActive ? <span className="badge badge-success">Active</span> : <span className="badge badge-neutral">Inactive</span>}</td>
                  <td className="small">
                    {m.account ? (
                      <>
                        {m.account.email}
                        <div className="muted">{!m.account.canSignIn ? <span className="badge badge-warning">Blocked</span> : m.account.lastLoginAt ? `Last sign-in ${fmtDate(m.account.lastLoginAt)}` : "Never signed in"}</div>
                      </>
                    ) : <span className="muted">No sign-in</span>}
                  </td>
                  <td className="btn-row">
                    {can("manufacturers.edit") ? <button className="btn btn-secondary btn-sm" onClick={() => open(m)}>Edit</button> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.id ? `Edit ${edit.name}` : "New manufacturer"} wide footer={<>
        <button className="btn btn-secondary" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn btn-primary" disabled={!edit?.name || uploading || Boolean(passwordError) || (isNewAccount && !edit?.password) || (edit?.showLogo && !edit?.logoId)} onClick={save}>Save</button>
      </>}>
        {edit ? (
          <>
            {error ? <Alert tone="danger">{error}</Alert> : null}
            <div className="grid grid-2">
              <TextField label="Manufacturer Name" value={edit.name} onChange={(name) => setEdit({ ...edit, name })} max={120} required error={fieldErrors.name} />
              {edit.id ? <SelectField label="Status" keepOrder value={edit.isActive ? "active" : "inactive"} onChange={(v) => setEdit({ ...edit, isActive: v === "active" })} options={[{ value: "active", label: "Active (shown on the website)" }, { value: "inactive", label: "Inactive (hidden on the website)" }]} /> : <span />}
            </div>

            <h3>Logo</h3>
            <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ ...LOGO_BOX, width: 180, height: 72 }}>
                {edit.preview ? <img src={edit.preview} alt="" style={{ maxWidth: 160, maxHeight: 56 }} /> : <span className="muted small">No logo yet</span>}
              </span>
              <div>
                <label className="btn btn-secondary btn-sm" style={{ cursor: uploading ? "wait" : "pointer" }}>
                  {uploading ? "Uploading…" : edit.logoId ? "Replace logo" : "Upload logo"}
                  <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif" className="visually-hidden" disabled={uploading} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
                </label>
                {edit.logoId ? <button type="button" className="btn btn-ghost btn-sm" style={{ marginLeft: 8 }} onClick={() => setEdit({ ...edit, logoId: null, preview: undefined, showLogo: false })}>Remove logo</button> : null}
              </div>
            </div>
            {fieldErrors.logoId ? <p className="small" style={{ color: "var(--color-danger)" }}>{fieldErrors.logoId}</p> : null}
            <Checkbox label="Show the logo on the website" checked={edit.showLogo} disabled={!edit.logoId} onChange={(showLogo) => setEdit({ ...edit, showLogo })} hint={edit.logoId ? undefined : "Upload a logo first."} />

            <h3 style={{ marginTop: 24 }}>Sign-in for the manufacturer area</h3>
            <div className="grid grid-2">
              <TextField label="E-mail address" type="email" value={edit.loginEmail} onChange={(loginEmail) => { setEdit({ ...edit, loginEmail }); setFieldErrors({ ...fieldErrors, loginEmail: "" }); }} error={fieldErrors.loginEmail || undefined} />
              <div>
                <div className="field" style={{ marginBottom: 4 }}>
                  <label htmlFor="mfr-pw">{edit.account ? "New password" : "Password"}{isNewAccount ? <span className="req-star" aria-hidden="true"> *</span> : null}</label>
                  <div className="password-wrap">
                    <input id="mfr-pw" type={showPassword ? "text" : "password"} autoComplete="new-password" value={edit.password} aria-invalid={Boolean(passwordError || fieldErrors.password)} aria-describedby={passwordError || fieldErrors.password ? "mfr-pw-hint" : undefined}
                      onChange={(e) => { setEdit({ ...edit, password: e.target.value }); setFieldErrors({ ...fieldErrors, password: "" }); }} />
                    <button type="button" className="password-toggle" onClick={() => setShowPassword((v) => !v)} aria-pressed={showPassword} aria-controls="mfr-pw">{showPassword ? "Hide" : "Show"}</button>
                  </div>
                  {passwordError || fieldErrors.password ? <span id="mfr-pw-hint" className="error">{fieldErrors.password || passwordError}</span> : null}
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setEdit({ ...edit, password: generatePassword() }); setShowPassword(true); }}>Generate a strong password</button>
              </div>
            </div>
            {edit.account ? <Checkbox label="Allowed to sign in" checked={edit.canSignIn} onChange={(canSignIn) => setEdit({ ...edit, canSignIn })} /> : null}
            {edit.password ? <p className="small muted">Pass the password on to the manufacturer securely (for example by phone). It is not shown again after saving.</p> : null}
          </>
        ) : null}
      </Dialog>
    </>
  );
}
