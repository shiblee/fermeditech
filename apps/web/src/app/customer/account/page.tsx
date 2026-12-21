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
            {me.company ? <div><dt>{t("company")}</dt><dd>{me.company.logo ? <img src={me.company.logo} alt="" style={{ display: "block", maxWidth: 160, maxHeight: 56, marginBottom: 4 }} /> : null}{me.company.name}</dd></div> : null}
            {me.organization ? <div><dt>{t("organization")}</dt><dd>{me.organization.name}</dd></div> : null}
            {me.location ? <div><dt>{t("branch")}</dt><dd>{me.location.name}</dd></div> : null}
            <div><dt>{t("signInEmail")}</dt><dd>{me.user.email}</dd></div>
            {me.user.phone ? <div><dt>{t("phone")}</dt><dd>{me.user.phone}</dd></div> : null}
            {me.profile?.address ? <div><dt>{t("address")}</dt><dd>{me.profile.address}</dd></div> : null}
            {me.profile && (me.profile.postalCode || me.profile.city) ? <div><dt>{t("postalCity")}</dt><dd>{[me.profile.postalCode, me.profile.city].filter(Boolean).join(" ")}</dd></div> : null}
            {me.profile?.contactPerson ? <div><dt>{t("contactPerson")}</dt><dd>{me.profile.contactPerson}</dd></div> : null}
            {me.profile?.facilityManager ? <div><dt>{t("facilityManager")}</dt><dd>{me.profile.facilityManager}</dd></div> : null}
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
