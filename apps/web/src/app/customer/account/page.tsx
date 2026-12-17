"use client";
// Customer portal → account: the signed-in person's details and change password.
import { useState } from "react";
import { passwordProblems } from "@fermeditech/shared";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { TextField, useToast } from "@/components/admin/ui";
import { CustomerShell, type Portal } from "@/components/customer/CustomerShell";

function Account({ me, t }: Portal) {
  const toast = useToast();
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const [errors, setErrors] = useState<{ currentPassword?: string; newPassword?: string }>({});
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErrors({});
    if (passwordProblems(pw.newPassword).length) return setErrors({ newPassword: t("passwordHint") });
    setBusy(true);
    try {
      await api("/auth/password", { body: pw });
      setPw({ currentPassword: "", newPassword: "" });
      toast(t("passwordChanged"));
    } catch (err) {
      const details = err instanceof ApiError ? (err.details as { path: string; message: string }[] | undefined) : undefined;
      if (details?.length) setErrors(Object.fromEntries(details.map((d) => [d.path, d.message])));
      else toast(errorText(err), true);
    } finally { setBusy(false); }
  };

  return (
    <>
      <div className="page-header"><div><h1>{t("accountTitle")}</h1></div></div>
      <div className="split">
        <section className="card">
          <h2>{t("yourDetails")}</h2>
          <dl className="inquiry-facts">
            <div><dt>{t("name")}</dt><dd>{me.user.name}</dd></div>
            {me.organization ? <div><dt>{t("organization")}</dt><dd>{me.organization.name}</dd></div> : null}
            {me.location ? <div><dt>{t("branch")}</dt><dd>{me.location.name}</dd></div> : null}
            <div><dt>{t("signInEmail")}</dt><dd>{me.user.email}</dd></div>
          </dl>
          <p className="small muted">{t("changeDetails")}</p>
        </section>
        <aside>
          <form className="card" onSubmit={submit} noValidate>
            <h2>{t("changePassword")}</h2>
            <TextField label={t("currentPassword")} type="password" value={pw.currentPassword} error={errors.currentPassword} onChange={(currentPassword) => { setPw({ ...pw, currentPassword }); setErrors({}); }} required />
            <TextField label={t("newPassword")} type="password" value={pw.newPassword} error={errors.newPassword} hint={errors.newPassword ? undefined : t("passwordHint")} onChange={(newPassword) => { setPw({ ...pw, newPassword }); setErrors({}); }} required />
            <button className="btn btn-primary" disabled={busy || !pw.currentPassword || !pw.newPassword}>{busy ? t("saving") : t("changePassword")}</button>
          </form>
        </aside>
      </div>
    </>
  );
}

export default function CustomerAccount() {
  return <CustomerShell>{(p) => <Account {...p} />}</CustomerShell>;
}
