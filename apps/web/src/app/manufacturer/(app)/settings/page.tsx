"use client";
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Checkbox, SelectField, SkeletonRows, useToast } from "@/components/admin/ui";

export default function ManufacturerSettings() {
  const toast = useToast();
  const [s, setS] = useState<{ notifyLocale: string; weeklyDigest: boolean } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api<{ manufacturer: { notifyLocale: string; weeklyDigest: boolean } }>("/manufacturer/overview").then((r) => setS({ notifyLocale: r.manufacturer.notifyLocale, weeklyDigest: r.manufacturer.weeklyDigest })).catch((e) => setError(errorText(e))); }, []);
  if (!s) return error ? <Alert tone="danger">{error}</Alert> : <SkeletonRows />;
  return (
    <>
      <div className="page-header"><div><h1>E-mail settings</h1><p>You receive an e-mail for every assignment, return and status change of your units.</p></div></div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <form className="card" style={{ maxWidth: 560 }} onSubmit={async (e) => {
        e.preventDefault(); setError("");
        try { await api("/manufacturer/settings", { method: "PUT", body: s }); toast("Settings saved"); } catch (err) { setError(errorText(err)); }
      }}>
        <SelectField label="Language of the e-mails" value={s.notifyLocale} onChange={(notifyLocale) => setS({ ...s, notifyLocale })} options={[{ value: "en", label: "English" }, { value: "nl", label: "Nederlands" }]} />
        <Checkbox label="Weekly report" checked={s.weeklyDigest} onChange={(weeklyDigest) => setS({ ...s, weeklyDigest })} hint="A weekly overview of all your units, with an analysis of trends and units that need attention." />
        <button className="btn btn-primary">Save</button>
        <p className="small muted" style={{ marginBottom: 0 }}>These settings apply to everyone at your company who receives Fermeditech e-mails.</p>
      </form>
    </>
  );
}
