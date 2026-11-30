"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { fmtDateTime, fmtDay, useT } from "@/lib/portal-i18n";
import { Icon } from "@/components/Icon";
import { Alert, SkeletonRows, useToast } from "@/components/admin/ui";
import { usePortal } from "@/components/portal/PortalShell";
import { SvcStatus } from "@/components/portal/SvcStatus";

interface D {
  id: string; reference: string; type: string; status: string; createdAt: string; issueDescription: string; preferredDate: string | null;
  manufacturerName: string | null; modelName: string | null; serialNumber: string | null; serviceLocation: Record<string, string> | null; workPerformed: string | null;
  device: { id: string; manufacturerName: string; modelName: string; serialNumber: string } | null;
  history: { id: string; toStatus: string; note: string | null; createdAt: string }[];
  appointments: { id: string; startsAt: string; endsAt: string; status: string }[];
  canCancel: boolean;
}
const tel = (p?: string) => `tel:${(p ?? "").replace(/[^+0-9]/g, "")}`;

export default function ServiceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const toast = useToast();
  const { info } = usePortal();
  const [d, setD] = useState<D | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api<D>(`/portal/service-requests/${id}`).then(setD).catch((e) => setError(errorText(e))), [id]);
  useEffect(() => { void load(); }, [load]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!d) return <SkeletonRows rows={8} />;
  const loc = d.serviceLocation ?? {};
  const upcoming = d.appointments.filter((a) => (a.status === "PLANNED" || a.status === "CONFIRMED") && new Date(a.endsAt) > new Date());
  const time = (x: string) => new Date(x).toLocaleTimeString(t.lang === "en" ? "en-GB" : "nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });

  return (
    <>
      <p className="small"><a href="/portal/service">← {t("svc.title")}</a></p>
      <div className="page-header">
        <div><h1>{t(`svc.type.${d.type}` as never)}</h1><p className="mono">{d.reference} · {fmtDay(d.createdAt, t.lang)}</p></div>
        <SvcStatus status={d.status} />
      </div>
      <div className="split">
        <div>
          <section className="card">
            <h2>{t("svc.issue")}</h2>
            <p style={{ whiteSpace: "pre-wrap" }}>{d.issueDescription}</p>
            <dl className="facts">
              <dt>{t("svc.device")}</dt><dd>{d.device ? <a href={`/portal/devices/${d.device.id}`}>{d.device.manufacturerName} {d.device.modelName} · SN {d.device.serialNumber}</a> : [d.manufacturerName, d.modelName, d.serialNumber ? `SN ${d.serialNumber}` : ""].filter(Boolean).join(" · ") || "—"}</dd>
              <dt>{t("svc.where")}</dt><dd>{[loc.street, [loc.postalCode, loc.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") || "—"}</dd>
              {d.preferredDate ? <><dt>{t("svc.preferredDate")}</dt><dd>{fmtDay(d.preferredDate, t.lang)}</dd></> : null}
            </dl>
          </section>
          {d.workPerformed ? <section className="card"><h2>{t("svc.workPerformed")}</h2><p style={{ whiteSpace: "pre-wrap" }}>{d.workPerformed}</p></section> : null}
          <section className="card">
            <h2>{t("svc.history")}</h2>
            <ol className="timeline">
              {d.history.map((h) => (
                <li key={h.id}>
                  <div><strong>{t(`svc.status.${h.toStatus}` as never)}</strong></div>
                  <div className="meta">{fmtDateTime(h.createdAt, t.lang)}</div>
                  {h.note && !h.note.startsWith("Received via") ? <div className="note">{h.note}</div> : null}
                </li>
              ))}
            </ol>
          </section>
        </div>
        <aside>
          <section className="card">
            <h2>{t("svc.appointment")}</h2>
            {upcoming.length ? upcoming.map((a) => (
              <p key={a.id} style={{ fontSize: "1.0625rem" }}><Icon name="calendar" /> <strong>{fmtDay(a.startsAt, t.lang)}</strong><br />{time(a.startsAt)} – {time(a.endsAt)}</p>
            )) : <p className="muted">{["COMPLETED", "CLOSED", "RESOLVED", "CANCELLED"].includes(d.status) ? "—" : t("svc.noAppointment")}</p>}
          </section>
          <section className="card">
            <h2>{t("overview.help")}</h2>
            {info.contact.customerServicePhone ? <a className="btn btn-secondary" style={{ width: "100%", marginBottom: 8 }} href={tel(info.contact.customerServicePhone)}><Icon name="headset" />{info.contact.customerServicePhone}</a> : null}
            {info.contact.emergencyPhone ? <a className="btn btn-danger" style={{ width: "100%" }} href={tel(info.contact.emergencyPhone)}><Icon name="phone" />24/7: {info.contact.emergencyPhone}</a> : null}
            {d.canCancel ? <button className="btn btn-ghost" style={{ width: "100%", marginTop: 12 }} onClick={async () => {
              if (!confirm(t("svc.confirmCancel"))) return;
              try { await api(`/portal/service-requests/${id}/cancel`, { body: {} }); toast(t("svc.cancelled")); void load(); } catch (e) { toast(errorText(e), true); }
            }}>{t("svc.cancel")}</button> : null}
          </section>
        </aside>
      </div>
    </>
  );
}
