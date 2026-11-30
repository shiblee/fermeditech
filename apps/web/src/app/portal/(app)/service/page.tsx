"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/admin-api";
import { fmtDateTime, fmtDay, useT } from "@/lib/portal-i18n";
import { Icon } from "@/components/Icon";
import { Checkbox, Empty, SkeletonRows } from "@/components/admin/ui";
import { PortalPagination } from "@/components/portal/PortalShell";
import { SvcStatus } from "@/components/portal/SvcStatus";

interface Row { id: string; reference: string; type: string; status: string; createdAt: string; manufacturerName: string | null; modelName: string | null; serialNumber: string | null; device: { id: string; manufacturerName: string; modelName: string } | null; nextAppointment: { startsAt: string } | null }

export default function ServiceList() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; pageCount: number } | null>(null);
  const load = useCallback(() => api(`/portal/service-requests?page=${page}${open ? "&open=1" : ""}`).then(setData), [page, open]);
  useEffect(() => { void load(); }, [load]);
  return (
    <>
      <div className="page-header">
        <div><h1>{t("svc.title")}</h1><p>{t("svc.intro")}</p></div>
        <a className="btn btn-primary" href="/portal/service/new"><Icon name="plus" />{t("svc.new")}</a>
      </div>
      <div className="toolbar"><Checkbox label={t("svc.openOnly")} checked={open} onChange={(v) => { setOpen(v); setPage(1); }} /></div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? (
        <div className="card"><Empty icon="wrench" title={t("svc.empty")}><a className="btn btn-primary" href="/portal/service/new">{t("svc.new")}</a></Empty></div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>{t("svc.col.request")}</th><th>{t("svc.device")}</th><th>{t("devices.col.status")}</th><th>{t("svc.col.appointment")}</th></tr></thead>
              <tbody>{data.items.map((r) => (
                <tr key={r.id}>
                  <td><a href={`/portal/service/${r.id}`} style={{ fontWeight: 600 }}>{t(`svc.type.${r.type}` as never)}</a><div className="mono small muted">{r.reference} · {fmtDay(r.createdAt, t.lang)}</div></td>
                  <td className="small">{r.device ? `${r.device.manufacturerName} ${r.device.modelName}` : [r.manufacturerName, r.modelName].filter(Boolean).join(" ") || "—"}</td>
                  <td><SvcStatus status={r.status} /></td>
                  <td className="small">{r.nextAppointment ? fmtDateTime(r.nextAppointment.startsAt, t.lang) : "—"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <PortalPagination page={page} pageCount={data.pageCount} onPage={setPage} />
        </>
      )}
    </>
  );
}
