"use client";
import { Suspense, useEffect, useId, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { useT } from "@/lib/portal-i18n";
import { Icon } from "@/components/Icon";
import { Alert, SelectField, TextField } from "@/components/admin/ui";
import { usePortal } from "@/components/portal/PortalShell";

interface Dev { id: string; manufacturerName: string; modelName: string; serialNumber: string; location: { name: string } | null }
const tel = (p?: string) => `tel:${(p ?? "").replace(/[^+0-9]/g, "")}`;

function Inner() {
  const t = useT();
  const { info, me } = usePortal();
  const sp = useSearchParams();
  const id = useId();
  const [devices, setDevices] = useState<Dev[]>([]);
  const [f, setF] = useState({ type: sp.get("type") ?? "MAINTENANCE", deviceId: sp.get("deviceId") ?? "", manufacturerName: "", modelName: "", serialNumber: "", issueDescription: "", preferredDate: "", phone: "", street: "", postalCode: "", city: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ id: string; reference: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  useEffect(() => {
    api("/portal/devices?registration=APPROVED&pageSize=100").then((r) => setDevices(r.items));
    api("/portal/profile").then((p) => set({ phone: p.phone ?? "", street: p.address.street ?? "", postalCode: p.address.postalCode ?? "", city: p.address.city ?? "" }));
  }, []);

  if (done) return (
    <div className="card">
      <Alert tone="success">{t("svc.submitted", { ref: done.reference })}</Alert>
      <a className="btn btn-primary" href={`/portal/service/${done.id}`}>{t("devices.details")}</a>
    </div>
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(""); setErrors({});
    try {
      const r = await api<{ id: string; reference: string }>("/portal/service-requests", { body: { ...f, deviceId: f.deviceId || null } });
      setDone(r);
    } catch (err) {
      if (err instanceof ApiError && Array.isArray(err.details)) setErrors(Object.fromEntries((err.details as { path: string; message: string }[]).map((d) => [d.path, d.message])));
      else setError(errorText(err));
    } finally { setBusy(false); }
  };

  return (
    <>
      <div className="page-header"><div><p className="small"><a href="/portal/service">← {t("svc.title")}</a></p><h1>{t("svc.new")}</h1><p>{t("svc.newIntro")}</p></div></div>
      {info.contact.emergencyPhone ? (
        <Alert tone="warning">{t("svc.breakdownWarning")} <a href={tel(info.contact.emergencyPhone)}><strong><Icon name="phone" /> {info.contact.emergencyPhone}</strong></a></Alert>
      ) : null}
      <form className="card" onSubmit={submit} noValidate>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <div className="grid grid-2" style={{ gap: "0 20px" }}>
          <SelectField label={t("svc.type")} value={f.type} onChange={(type) => set({ type })} options={["MAINTENANCE", "REPAIR", "BREAKDOWN", "INSPECTION", "INSTALLATION"].map((v) => ({ value: v, label: t(`svc.type.${v}` as never) }))} />
          <SelectField label={t("svc.device")} value={f.deviceId} onChange={(deviceId) => set({ deviceId })} options={[...devices.map((d) => ({ value: d.id, label: `${d.manufacturerName} ${d.modelName} · SN ${d.serialNumber}${d.location ? ` · ${d.location.name}` : ""}` })), { value: "", label: t("svc.otherDevice") }]} />
        </div>
        {!f.deviceId ? (
          <div className="grid grid-3" style={{ gap: "0 20px" }}>
            <TextField label={t("devices.manufacturer")} value={f.manufacturerName} onChange={(manufacturerName) => set({ manufacturerName })} />
            <TextField label={t("devices.model")} value={f.modelName} onChange={(modelName) => set({ modelName })} />
            <TextField label={t("devices.serial")} value={f.serialNumber} onChange={(serialNumber) => set({ serialNumber })} />
          </div>
        ) : null}
        <TextField label={t("svc.issue")} value={f.issueDescription} onChange={(issueDescription) => set({ issueDescription })} multiline rows={5} max={3000} required hint={t("svc.issueHint")} error={errors.issueDescription} />
        {f.type !== "BREAKDOWN" ? (
          <div className="field" style={{ maxWidth: 260 }}><label htmlFor={`${id}-d`}>{t("svc.preferredDate")} ({t("common.optional")})</label><input id={`${id}-d`} type="date" min={new Date().toISOString().slice(0, 10)} value={f.preferredDate} onChange={(e) => set({ preferredDate: e.target.value })} /></div>
        ) : null}
        <h2 style={{ fontSize: "1.0625rem", marginTop: 8 }}>{t("svc.where")}</h2>
        <div className="grid grid-2" style={{ gap: "0 20px" }}>
          <TextField label={t("org.street")} value={f.street} onChange={(street) => set({ street })} required error={errors.street} />
          <TextField label={t("svc.phone")} type="tel" value={f.phone} onChange={(phone) => set({ phone })} required error={errors.phone} />
          <TextField label={t("org.postalCode")} value={f.postalCode} onChange={(postalCode) => set({ postalCode })} required error={errors.postalCode} />
          <TextField label={t("org.city")} value={f.city} onChange={(city) => set({ city })} required error={errors.city} />
        </div>
        <p className="small muted">{me.user!.firstName} {me.user!.lastName} · {me.user!.email}</p>
        <button className="btn btn-primary" disabled={busy || f.issueDescription.trim().length < 5}>{busy ? t("common.saving") : t("svc.submit")}</button>
      </form>
    </>
  );
}
export default function NewServiceRequest() {
  return <Suspense><Inner /></Suspense>;
}
