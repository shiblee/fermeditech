"use client";
import { Fragment, use, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { fmtDateTime, fmtDay, useT } from "@/lib/portal-i18n";
import { Icon } from "@/components/Icon";
import { Alert, SkeletonRows } from "@/components/admin/ui";
import { StatusPill, usePortal } from "@/components/portal/PortalShell";

interface Detail {
  id: string; reference: string | null; manufacturerName: string; modelName: string; serialNumber: string; udi: string | null; assetReference: string | null;
  ownershipType: string; supplier: string | null; purchaseDate: string | null; installationDate: string | null; warrantyUntil: string | null;
  lastMaintenanceAt: string | null; nextMaintenanceAt: string | null; createdAt: string; customerNotes: string | null;
  registrationStatus: string; operationalStatus: string; maintenanceStatus: string; qrUrl: string | null; canEdit: boolean;
  organization: { name: string } | null; location: { name: string; city: string } | null; department: { name: string } | null;
  history: { id: string; field: string; fromValue: string | null; toValue: string; note: string | null; createdAt: string; actor: string }[];
  schedules: { id: string; kind: string; dueAt: string; completedAt: string | null }[];
}
const PREFIX: Record<string, string> = { registration: "reg", operational: "ops", maintenance: "mnt" };
const tel = (p?: string) => `tel:${(p ?? "").replace(/[^+0-9]/g, "")}`;

export default function DeviceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const { info } = usePortal();
  const [d, setD] = useState<Detail | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<Detail>(`/portal/devices/${id}`).then((r) => {
      setD(r);
      if (r.qrUrl) api<{ dataUrl: string }>(`/portal/devices/${id}/qr`).then((q) => setQr(q.dataUrl)).catch(() => {});
    }).catch((e) => setError(errorText(e)));
  }, [id]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!d) return <SkeletonRows rows={8} />;
  const lastNote = d.history.find((h) => h.field === "registration" && h.toValue === d.registrationStatus)?.note;
  const facts: [string, string | null][] = [
    [t("devices.reference"), d.reference], [t("devices.serial"), d.serialNumber], [t("devices.udi"), d.udi], [t("devices.assetRef"), d.assetReference],
    [t("devices.ownership"), t(`devices.own.${d.ownershipType}` as never)], [t("devices.supplier"), d.supplier],
    [t("devices.purchaseDate"), d.purchaseDate ? fmtDay(d.purchaseDate, t.lang) : null], [t("devices.installationDate"), d.installationDate ? fmtDay(d.installationDate, t.lang) : null],
    [t("devices.warrantyUntil"), d.warrantyUntil ? fmtDay(d.warrantyUntil, t.lang) : null],
    [t("devices.lastMaintenance"), d.lastMaintenanceAt ? fmtDay(d.lastMaintenanceAt, t.lang) : null],
    [t("devices.organization"), d.organization ? [d.organization.name, d.location ? `${d.location.name}, ${d.location.city}` : null, d.department?.name].filter(Boolean).join(" · ") : null],
    [t("devices.registeredOn"), fmtDay(d.createdAt, t.lang)], [t("devices.notes"), d.customerNotes],
  ];

  return (
    <>
      <p className="small"><a href="/portal/devices">← {t("devices.title")}</a></p>
      <div className="page-header">
        <div className="device-head">
          <span className="ico"><Icon name="device" /></span>
          <div><h1 style={{ marginBottom: 4 }}>{d.manufacturerName} {d.modelName}</h1><p className="mono">SN {d.serialNumber}{d.reference ? ` · ${d.reference}` : ""}</p></div>
        </div>
        <div className="btn-row">
          {d.canEdit ? <a className="btn btn-primary" href={`/portal/devices/${id}/edit`}><Icon name="edit" />{t("common.edit")}</a> : null}
          {d.registrationStatus === "APPROVED" ? <a className="btn btn-secondary" href={`/portal/service/new?deviceId=${id}`}><Icon name="wrench" />{t("svc.new")}</a> : null}
          {info.contact.emergencyPhone && d.registrationStatus === "APPROVED" ? <a className="btn btn-danger" href={tel(info.contact.emergencyPhone)}><Icon name="phone" />{t("devices.reportProblem")}</a> : null}
        </div>
      </div>

      {d.registrationStatus === "CORRECTION_REQUESTED" ? <Alert tone="warning"><strong>{t("devices.correctionTitle")}:</strong> {lastNote}</Alert> : null}
      {d.registrationStatus === "REJECTED" ? <Alert tone="danger"><strong>{t("devices.rejectedTitle")}:</strong> {lastNote}</Alert> : null}
      {d.registrationStatus === "SUBMITTED" || d.registrationStatus === "VERIFICATION_PENDING" ? <Alert tone="info">{t("devices.pendingInfo")}</Alert> : null}

      <div className="status-strip">
        <div><span className="k">{t("field.registration")}</span><StatusPill kind="reg" value={d.registrationStatus} /></div>
        <div><span className="k">{t("field.operational")}</span><StatusPill kind="ops" value={d.operationalStatus} /></div>
        <div><span className="k">{t("devices.nextMaintenance")}</span>{d.registrationStatus === "APPROVED" ? <><StatusPill kind="mnt" value={d.maintenanceStatus} /> <span className="small">{fmtDay(d.nextMaintenanceAt, t.lang)}</span></> : "—"}</div>
      </div>

      <div className="split">
        <div>
          <section className="card">
            <h2>{t("devices.details")}</h2>
            <dl className="facts">{facts.filter(([, v]) => v).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
          </section>
          <section className="card">
            <h2>{t("devices.history")}</h2>
            <ol className="timeline">
              {d.history.map((h) => (
                <li key={h.id}>
                  <div><strong>{t(`field.${h.field}` as never)}:</strong> {t(`${PREFIX[h.field]}.${h.toValue}` as never)}</div>
                  <div className="meta">{fmtDateTime(h.createdAt, t.lang)} · {h.actor}</div>
                  {h.note ? <div className="note">{h.note}</div> : null}
                </li>
              ))}
            </ol>
          </section>
        </div>
        <aside>
          {qr ? (
            <section className="card qr-box">
              <h2>{t("devices.qrTitle")}</h2>
              <img src={qr} alt={`QR ${d.reference ?? ""}`} />
              <p className="small muted" style={{ textAlign: "left" }}>{t("devices.qrText")}</p>
              <button className="btn btn-secondary" style={{ width: "100%" }} onClick={() => window.print()}><Icon name="printer" />{t("devices.print")}</button>
              <div className="print-label" aria-hidden="true">
                <img src={qr} alt="" />
                <div><div className="t">{d.manufacturerName} {d.modelName}</div><div>SN {d.serialNumber}</div><div>{d.reference}</div><div>{info.contact.emergencyPhone ? `24/7: ${info.contact.emergencyPhone}` : ""}</div></div>
              </div>
            </section>
          ) : null}
          {d.schedules.length ? (
            <section className="card">
              <h2>{t("devices.schedule")}</h2>
              <ul className="list-plain">
                {d.schedules.map((s) => (
                  <li key={s.id}><span>{t(`kind.${s.kind}` as never)}</span><span className="small">{s.completedAt ? t("schedule.done", { date: fmtDay(s.completedAt, t.lang) }) : fmtDay(s.dueAt, t.lang)}</span></li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
