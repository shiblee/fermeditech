"use client";
// Manufacturer area → Account: the manufacturer's details and change password.
import { useState } from "react";
import { passwordProblems } from "@fermeditech/shared";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { PASSWORD_HINT } from "@/lib/password-hint";
import { TextField, useToast } from "@/components/admin/ui";
import { ManufacturerShell, type ManufacturerMe } from "@/components/manufacturer/ManufacturerShell";

function Account({ me }: { me: ManufacturerMe }) {
  const toast = useToast();
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [pwErrors, setPwErrors] = useState<{ currentPassword?: string; newPassword?: string }>({});
  const [busy, setBusy] = useState(false);
  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault(); setPwErrors({});
    if (passwordProblems(pw.newPassword).length) return setPwErrors({ newPassword: PASSWORD_HINT });
    setBusy(true);
    try {
      await api("/auth/password", { body: pw });
      setPw({ currentPassword: "", newPassword: "" });
      toast("Password changed");
    } catch (err) {
      const details = err instanceof ApiError ? (err.details as { path: string; message: string }[] | undefined) : undefined;
      if (details?.length) setPwErrors(Object.fromEntries(details.map((d) => [d.path, d.message])));
      else toast(errorText(err), true);
    } finally { setBusy(false); }
  };

  return (
    <>
      <div className="page-header"><div><h1>Account</h1></div></div>
      <div className="split">
        <section className="card">
          <h2>Your details</h2>
          {me.manufacturer.logo ? (
            <span style={{ display: "grid", placeItems: "center", width: 200, height: 80, background: "#fff", border: "1px solid var(--color-border)", borderRadius: 8, marginBottom: 16 }}>
              <img src={me.manufacturer.logo.small} alt={me.manufacturer.name} style={{ maxWidth: 180, maxHeight: 64 }} />
            </span>
          ) : null}
          <dl className="inquiry-facts">
            <div><dt>Name</dt><dd>{me.manufacturer.name}</dd></div>
            <div><dt>Products</dt><dd>{me.manufacturer.productCount} on the Fermeditech website</dd></div>
            <div><dt>Sign-in e-mail</dt><dd>{me.email}</dd></div>
          </dl>
          <p className="small muted">To change these details or your e-mail address, contact Fermeditech.</p>
        </section>
        <aside>
          <form className="card" onSubmit={changePassword} noValidate>
            <h2>Change password</h2>
            <TextField label="Current password" type="password" value={pw.currentPassword} error={pwErrors.currentPassword} onChange={(currentPassword) => { setPw({ ...pw, currentPassword }); setPwErrors({}); }} required />
            <TextField label="New password" type="password" value={pw.newPassword} error={pwErrors.newPassword} hint={pwErrors.newPassword ? undefined : PASSWORD_HINT} onChange={(newPassword) => { setPw({ ...pw, newPassword }); setPwErrors({}); }} required />
            <button className="btn btn-primary" disabled={busy || !pw.currentPassword || !pw.newPassword}>{busy ? "Saving…" : "Change password"}</button>
          </form>
        </aside>
      </div>
    </>
  );
}

export default function ManufacturerAccount() {
  return <ManufacturerShell>{(me) => <Account me={me} />}</ManufacturerShell>;
}
