"use client";
import { useEffect, useId, useState } from "react";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { useT } from "@/lib/portal-i18n";
import { Alert, SelectField, TextField } from "../admin/ui";
import { usePortal } from "./PortalShell";

export interface DeviceValues {
  productId: string | null; manufacturerName: string; modelName: string; serialNumber: string; udi: string; assetReference: string;
  ownershipType: string; supplier: string; purchaseDate: string; installationDate: string; warrantyUntil: string;
  organizationId: string; locationId: string; departmentId: string; customerNotes: string;
}
export const EMPTY_DEVICE: DeviceValues = {
  productId: null, manufacturerName: "", modelName: "", serialNumber: "", udi: "", assetReference: "", ownershipType: "OWNED", supplier: "",
  purchaseDate: "", installationDate: "", warrantyUntil: "", organizationId: "", locationId: "", departmentId: "", customerNotes: "",
};

interface Model { id: string; manufacturer: string; name: string }
interface OrgDetail { locations: { id: string; name: string; city: string }[]; departments: { id: string; name: string; locationId: string | null }[] }

function DateField({ label, value, onChange, max }: { label: string; value: string; onChange: (v: string) => void; max?: string }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label><input id={id} type="date" value={value} max={max} onChange={(e) => onChange(e.target.value)} /></div>;
}

export function DeviceForm({ initial, onSubmit, submitLabel }: { initial: DeviceValues; onSubmit: (v: DeviceValues) => Promise<void>; submitLabel: string }) {
  const t = useT();
  const { info } = usePortal();
  const [v, setV] = useState<DeviceValues>(initial);
  const [models, setModels] = useState<Model[]>([]);
  const [manufacturers, setManufacturers] = useState<string[]>([]);
  const [showSuggest, setShowSuggest] = useState(false);
  const [org, setOrg] = useState<OrgDetail | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<DeviceValues>) => setV((x) => ({ ...x, ...p }));
  const today = new Date().toISOString().slice(0, 10);
  const listId = useId();

  useEffect(() => {
    const h = setTimeout(() => {
      api<{ models: Model[]; manufacturers: string[] }>(`/portal/models?q=${encodeURIComponent(v.modelName)}`).then((r) => { setModels(r.models); setManufacturers(r.manufacturers); }).catch(() => {});
    }, 200);
    return () => clearTimeout(h);
  }, [v.modelName]);

  useEffect(() => {
    if (!v.organizationId) { setOrg(null); return; }
    api<OrgDetail>(`/portal/organizations/${v.organizationId}`).then(setOrg).catch(() => setOrg(null));
  }, [v.organizationId]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(""); setErrors({});
    try {
      await onSubmit(v);
    } catch (err) {
      if (err instanceof ApiError && err.code === "DUPLICATE_SERIAL") setErrors({ serialNumber: t("devices.duplicate") });
      else if (err instanceof ApiError && Array.isArray(err.details)) setErrors(Object.fromEntries((err.details as { path: string; message: string }[]).map((d) => [d.path, d.message])));
      else setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const departments = org?.departments.filter((d) => !v.locationId || !d.locationId || d.locationId === v.locationId) ?? [];

  return (
    <form onSubmit={submit} noValidate className="card">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <section className="form-section">
        <h2>{t("devices.section.device")}</h2>
        <div className="grid grid-2" style={{ gap: "0 20px" }}>
          <div className="suggestions" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setShowSuggest(false); }}>
            <TextField label={t("devices.model")} value={v.modelName} required error={errors.modelName} hint={t("devices.modelHint")}
              onChange={(modelName) => { set({ modelName, productId: null }); setShowSuggest(true); }} />
            {showSuggest && models.length && v.modelName.length >= 2 ? (
              <ul>
                {models.map((m) => (
                  <li key={m.id}><button type="button" onClick={() => { set({ productId: m.id, modelName: m.name.replace(new RegExp(`^${m.manufacturer}\\s+`, "i"), ""), manufacturerName: m.manufacturer || v.manufacturerName }); setShowSuggest(false); }}>
                    <strong>{m.name}</strong>{m.manufacturer ? <span className="muted small"> · {m.manufacturer}</span> : null}
                  </button></li>
                ))}
              </ul>
            ) : null}
          </div>
          <div className="field">
            <label htmlFor={`${listId}-m`}>{t("devices.manufacturer")}<span aria-hidden="true"> *</span></label>
            <input id={`${listId}-m`} type="text" list={listId} value={v.manufacturerName} onChange={(e) => set({ manufacturerName: e.target.value })} required aria-invalid={errors.manufacturerName ? true : undefined} />
            <datalist id={listId}>{manufacturers.map((m) => <option key={m} value={m} />)}</datalist>
            {errors.manufacturerName ? <span className="error">{errors.manufacturerName}</span> : null}
          </div>
          <TextField label={t("devices.serial")} value={v.serialNumber} onChange={(serialNumber) => set({ serialNumber })} required hint={t("devices.serialHint")} error={errors.serialNumber} />
          <TextField label={`${t("devices.udi")} (${t("common.optional")})`} value={v.udi} onChange={(udi) => set({ udi })} />
          <TextField label={`${t("devices.assetRef")} (${t("common.optional")})`} value={v.assetReference} onChange={(assetReference) => set({ assetReference })} />
        </div>
      </section>

      <section className="form-section">
        <h2>{t("devices.section.ownership")}</h2>
        <div className="grid grid-2" style={{ gap: "0 20px" }}>
          <SelectField label={t("devices.ownership")} value={v.ownershipType} onChange={(ownershipType) => set({ ownershipType })}
            options={["OWNED", "RENTED", "LEASED", "LOANED"].map((o) => ({ value: o, label: t(`devices.own.${o}` as never) }))} />
          <TextField label={`${t("devices.supplier")} (${t("common.optional")})`} value={v.supplier} onChange={(supplier) => set({ supplier })} />
          <DateField label={`${t("devices.purchaseDate")} (${t("common.optional")})`} value={v.purchaseDate} max={today} onChange={(purchaseDate) => set({ purchaseDate })} />
          <DateField label={`${t("devices.installationDate")} (${t("common.optional")})`} value={v.installationDate} onChange={(installationDate) => set({ installationDate })} />
          <DateField label={`${t("devices.warrantyUntil")} (${t("common.optional")})`} value={v.warrantyUntil} onChange={(warrantyUntil) => set({ warrantyUntil })} />
        </div>
      </section>

      {info.organizations.length ? (
        <section className="form-section">
          <h2>{t("devices.section.placement")}</h2>
          <div className="grid grid-3" style={{ gap: "0 20px" }}>
            <SelectField label={t("devices.organization")} value={v.organizationId} onChange={(organizationId) => set({ organizationId, locationId: "", departmentId: "" })}
              options={[{ value: "", label: t("devices.personal") }, ...info.organizations.map((o) => ({ value: o.id, label: o.name }))]} />
            {org ? (
              <>
                <SelectField label={t("devices.location")} value={v.locationId} onChange={(locationId) => set({ locationId, departmentId: "" })}
                  options={[{ value: "", label: t("org.anyLocation") }, ...org.locations.map((l) => ({ value: l.id, label: `${l.name}, ${l.city}` }))]} />
                <SelectField label={t("devices.department")} value={v.departmentId} onChange={(departmentId) => set({ departmentId })}
                  options={[{ value: "", label: "—" }, ...departments.map((d) => ({ value: d.id, label: d.name }))]} />
              </>
            ) : null}
          </div>
        </section>
      ) : null}

      <section className="form-section">
        <TextField label={`${t("devices.notes")} (${t("common.optional")})`} value={v.customerNotes} onChange={(customerNotes) => set({ customerNotes })} multiline rows={3} max={2000} />
      </section>

      <div className="btn-row">
        <button className="btn btn-primary" disabled={busy || !v.modelName || !v.manufacturerName || !v.serialNumber}>{busy ? t("common.saving") : submitLabel}</button>
        <a className="btn btn-secondary" href="/portal/devices">{t("common.cancel")}</a>
      </div>
    </form>
  );
}

export const toPayload = (v: DeviceValues) => ({
  ...v,
  organizationId: v.organizationId || null, locationId: v.locationId || null, departmentId: v.departmentId || null,
  purchaseDate: v.purchaseDate || null, installationDate: v.installationDate || null, warrantyUntil: v.warrantyUntil || null,
});
