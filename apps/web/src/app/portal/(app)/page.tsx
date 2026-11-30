"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/admin-api";
import { useT } from "@/lib/portal-i18n";
import { Icon } from "@/components/Icon";
import { Alert, SkeletonRows } from "@/components/admin/ui";
import { DateChip, usePortal } from "@/components/portal/PortalShell";

interface Overview {
  devices: { total: number; byRegistration: Record<string, number>; maintenanceDue: number };
  upcoming: { id: string; kind: string; dueAt: string; device: { id: string; manufacturerName: string; modelName: string; serialNumber: string } }[];
  features: { deviceRegistration: boolean };
  contact: { customerServicePhone?: string; emergencyPhone?: string; customerServiceEmail?: string };
}
const tel = (p?: string) => `tel:${(p ?? "").replace(/[^+0-9]/g, "")}`;

export default function PortalHome() {
  const t = useT();
  const { me } = usePortal();
  const [o, setO] = useState<Overview | null>(null);
  useEffect(() => { api<Overview>("/portal/overview").then(setO); }, []);
  if (!o) return <SkeletonRows rows={6} />;
  const reg = o.devices.byRegistration;
  const pending = (reg.SUBMITTED ?? 0) + (reg.VERIFICATION_PENDING ?? 0);
  const corrections = reg.CORRECTION_REQUESTED ?? 0;

  return (
    <>
      <section className="hero-card">
        <div>
          <h1>{t("overview.welcome", { name: me.user!.firstName })}</h1>
          <p>{t("overview.intro")}</p>
        </div>
        {o.features.deviceRegistration ? <a className="btn btn-primary" href="/portal/devices/new"><Icon name="plus" />{t("overview.register")}</a> : null}
      </section>

      {corrections ? (
        <Alert tone="warning"><a href="/portal/devices?registration=CORRECTION_REQUESTED"><strong>{t("overview.correctionAlert", { count: corrections })}</strong></a></Alert>
      ) : null}

      <div className="grid grid-4" style={{ marginBottom: 20 }}>
        <a className="card stat" href="/portal/devices"><span className="ico"><Icon name="device" /></span><span className="value">{o.devices.total}</span><span className="label">{t("overview.devices")}</span></a>
        <a className="card stat" href="/portal/devices?registration=APPROVED"><span className="ico"><Icon name="check" /></span><span className="value">{reg.APPROVED ?? 0}</span><span className="label">{t("overview.approved")}</span></a>
        <a className={`card stat${corrections ? " warn" : ""}`} href={corrections ? "/portal/devices?registration=CORRECTION_REQUESTED" : "/portal/devices?registration=SUBMITTED"}><span className="ico"><Icon name="clock" /></span><span className="value">{pending + corrections}</span><span className="label">{corrections ? t("overview.actionNeeded") : t("overview.pending")}</span></a>
        <a className={`card stat${o.devices.maintenanceDue ? " warn" : ""}`} href="/portal/devices?maintenance=MAINTENANCE_DUE"><span className="ico"><Icon name="wrench" /></span><span className="value">{o.devices.maintenanceDue}</span><span className="label">{t("overview.due")}</span></a>
      </div>

      <div className="split">
        <section className="card">
          <div className="card-head"><h2>{t("overview.upcoming")}</h2></div>
          {o.devices.total === 0 ? (
            <div className="empty">
              <Icon name="device" />
              <h3>{t("overview.empty")}</h3>
              <p className="muted">{t("overview.emptyText")}</p>
              {o.features.deviceRegistration ? <a className="btn btn-primary" href="/portal/devices/new">{t("overview.register")}</a> : <p className="muted">{t("devices.disabled")}</p>}
            </div>
          ) : o.upcoming.length === 0 ? <p className="muted">{t("overview.noUpcoming")}</p> : (
            <ul className="list-plain">
              {o.upcoming.map((u) => (
                <li key={u.id}>
                  <DateChip date={u.dueAt} />
                  <div style={{ flex: 1 }}>
                    <a href={`/portal/devices/${u.device.id}`}><strong>{u.device.manufacturerName} {u.device.modelName}</strong></a>
                    <div className="muted small">{t(`kind.${u.kind}` as never)} · SN {u.device.serialNumber}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <aside className="card">
          <h2>{t("overview.help")}</h2>
          <p className="small">{t("overview.helpText")}</p>
          {o.contact.emergencyPhone ? <a className="btn btn-danger" style={{ width: "100%", marginBottom: 8 }} href={tel(o.contact.emergencyPhone)}><Icon name="phone" />{t("common.emergency")}: {o.contact.emergencyPhone}</a> : null}
          {o.contact.customerServicePhone ? <a className="btn btn-secondary" style={{ width: "100%", marginBottom: 8 }} href={tel(o.contact.customerServicePhone)}><Icon name="headset" />{t("common.customerService")}: {o.contact.customerServicePhone}</a> : null}
          {o.contact.customerServiceEmail ? <a className="btn btn-ghost" style={{ width: "100%" }} href={`mailto:${o.contact.customerServiceEmail}`}><Icon name="mail" />{o.contact.customerServiceEmail}</a> : null}
        </aside>
      </div>
    </>
  );
}
