"use client";
import { useState } from "react";
import { api } from "@/lib/admin-api";
import { useT } from "@/lib/portal-i18n";
import { Alert } from "@/components/admin/ui";
import { usePortal } from "@/components/portal/PortalShell";
import { DeviceForm, EMPTY_DEVICE, toPayload } from "@/components/portal/DeviceForm";

export default function NewDevice() {
  const t = useT();
  const { info, refresh } = usePortal();
  const [done, setDone] = useState<{ id: string; reference: string } | null>(null);
  if (!info.features.deviceRegistration) return <><h1>{t("devices.newTitle")}</h1><Alert tone="info">{t("devices.disabled")}</Alert></>;
  return (
    <>
      <div className="page-header">
        <div><p className="small"><a href="/portal/devices">← {t("devices.title")}</a></p><h1>{t("devices.newTitle")}</h1><p style={{ maxWidth: "70ch" }}>{t("devices.newIntro")}</p></div>
      </div>
      {done ? (
        <div className="card">
          <Alert tone="success">{t("devices.submitted", { ref: done.reference })}</Alert>
          <div className="btn-row"><a className="btn btn-primary" href={`/portal/devices/${done.id}`}>{t("devices.details")}</a><a className="btn btn-secondary" href="/portal/devices/new" onClick={() => setDone(null)}>{t("overview.register")}</a></div>
        </div>
      ) : (
        <DeviceForm initial={EMPTY_DEVICE} submitLabel={t("devices.submit")} onSubmit={async (v) => {
          const r = await api<{ id: string; reference: string }>("/portal/devices", { body: toPayload(v) });
          setDone(r);
          void refresh();
          window.scrollTo({ top: 0, behavior: "smooth" });
        }} />
      )}
    </>
  );
}
