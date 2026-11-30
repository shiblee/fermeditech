"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/admin-api";
import { fmtDateTime, useT, type PortalKey } from "@/lib/portal-i18n";
import { Empty, SkeletonRows } from "@/components/admin/ui";
import { PortalPagination, usePortal } from "@/components/portal/PortalShell";

interface N { id: string; kind: string; payload: Record<string, string>; readAt: string | null; createdAt: string }

export default function Notifications() {
  const t = useT();
  const { refresh } = usePortal();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: N[]; pageCount: number } | null>(null);
  const load = useCallback(() => api(`/portal/notifications?page=${page}`).then(setData), [page]);
  useEffect(() => { void load(); }, [load]);
  const markAll = async () => { await api("/portal/notifications/read", { body: {} }); await load(); await refresh(); };
  const text = (n: N) => {
    const key = `notif.${n.kind}` as PortalKey;
    const status = n.payload.status ? t(`svc.status.${n.payload.status}` as PortalKey) : "";
    return t(key, { device: n.payload.deviceName ?? "", note: n.payload.note ?? "", date: n.payload.dueDate ?? n.payload.dueAt ?? "", org: n.payload.organizationName ?? "", ref: n.payload.reference ?? "", status, when: n.payload.when ?? "", title: n.payload.title ?? "", rstatus: n.payload.status && n.kind === "rental.update" ? t(`rnt.status.${n.payload.status}` as PortalKey) : "", hstatus: n.payload.status && n.kind === "holiday.update" ? t(`hol.status.${n.payload.status}` as PortalKey) : "", tstatus: n.payload.status && n.kind === "training.update" ? t(`trn.status.${n.payload.status}` as PortalKey) : "", course: n.payload.course ?? "" }).replace(/\.\s*$/, ".");
  };
  const href = (n: N) => (n.payload.bookingId && n.kind === "training.update" ? "/portal/training" : n.payload.holidayId ? `/portal/holiday/${n.payload.holidayId}` : n.payload.rentalId ? `/portal/rentals/${n.payload.rentalId}` : n.payload.quotationId ? `/portal/quotations/${n.payload.quotationId}` : n.payload.serviceRequestId ? `/portal/service/${n.payload.serviceRequestId}` : n.payload.deviceId ? `/portal/devices/${n.payload.deviceId}` : n.payload.organizationId ? `/portal/organizations/${n.payload.organizationId}` : undefined);
  return (
    <>
      <div className="page-header">
        <div><h1>{t("notif.title")}</h1></div>
        {data?.items.some((n) => !n.readAt) ? <button className="btn btn-secondary" onClick={markAll}>{t("notif.markAll")}</button> : null}
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? <div className="card"><Empty icon="bell" title={t("notif.empty")} /></div> : (
        <section className="card">
          <ul className="list-plain">
            {data.items.map((n) => (
              <li key={n.id} style={{ justifyContent: "flex-start" }}>
                <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 5, flex: "none", background: n.readAt ? "transparent" : "var(--color-accent)" }} />
                <div style={{ flex: 1 }}>
                  {href(n) ? <a href={href(n)} style={{ fontWeight: n.readAt ? 400 : 700 }}>{text(n)}</a> : <span style={{ fontWeight: n.readAt ? 400 : 700 }}>{text(n)}</span>}
                  {!n.readAt ? <span className="visually-hidden"> ({t("notif.unread")})</span> : null}
                  <div className="muted small">{fmtDateTime(n.createdAt, t.lang)}</div>
                </div>
              </li>
            ))}
          </ul>
          <PortalPagination page={page} pageCount={data.pageCount} onPage={setPage} />
        </section>
      )}
    </>
  );
}
