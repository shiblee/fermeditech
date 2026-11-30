"use client";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, errorText } from "@/lib/admin-api";
import { fmtDay, useT } from "@/lib/portal-i18n";
import { Icon } from "@/components/Icon";
import { Alert, Empty, SkeletonRows } from "@/components/admin/ui";
import { PortalPagination, StatusPill, usePortal } from "@/components/portal/PortalShell";

interface Row {
  id: string; reference: string | null; manufacturerName: string; modelName: string; serialNumber: string;
  registrationStatus: string; operationalStatus: string; maintenanceStatus: string; nextMaintenanceAt: string | null;
  organization: { name: string } | null; location: { name: string } | null; department: { name: string } | null;
}

function Inner() {
  const t = useT();
  const { info } = usePortal();
  const sp = useSearchParams();
  const [f, setF] = useState({ q: "", registration: sp.get("registration") ?? "", maintenance: sp.get("maintenance") ?? "", organizationId: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: Row[]; total: number; pageCount: number } | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    const qs = new URLSearchParams({ page: String(page) });
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    api(`/portal/devices?${qs}`).then(setData).catch((e) => setError(errorText(e)));
  }, [f, page]);
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);
  const setFilter = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setPage(1); };

  return (
    <>
      <div className="page-header">
        <div><h1>{t("devices.title")}</h1><p>{t("devices.intro")}</p></div>
        {info.features.deviceRegistration ? <a className="btn btn-primary" href="/portal/devices/new"><Icon name="plus" />{t("overview.register")}</a> : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="toolbar">
        <input type="search" aria-label={t("common.search")} placeholder={t("devices.searchPlaceholder")} value={f.q} onChange={(e) => setFilter({ q: e.target.value })} />
        <select aria-label={t("field.registration")} value={f.registration} onChange={(e) => setFilter({ registration: e.target.value })}>
          <option value="">{t("field.registration")}: {t("common.all").toLowerCase()}</option>
          {["SUBMITTED", "VERIFICATION_PENDING", "CORRECTION_REQUESTED", "APPROVED", "REJECTED"].map((s) => <option key={s} value={s}>{t(`reg.${s}` as never)}</option>)}
        </select>
        <select aria-label={t("field.maintenance")} value={f.maintenance} onChange={(e) => setFilter({ maintenance: e.target.value })}>
          <option value="">{t("field.maintenance")}: {t("common.all").toLowerCase()}</option>
          {["OK", "MAINTENANCE_DUE", "UNDER_MAINTENANCE", "UNDER_REPAIR"].map((s) => <option key={s} value={s}>{t(`mnt.${s}` as never)}</option>)}
        </select>
        {info.organizations.length ? (
          <select aria-label={t("devices.organization")} value={f.organizationId} onChange={(e) => setFilter({ organizationId: e.target.value })}>
            <option value="">{t("devices.organization")}: {t("common.all").toLowerCase()}</option>
            {info.organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        ) : null}
      </div>
      {!data ? <SkeletonRows /> : data.items.length === 0 ? (
        <div className="card"><Empty icon="device" title={t("devices.empty")}>{info.features.deviceRegistration ? <a className="btn btn-primary" href="/portal/devices/new">{t("overview.register")}</a> : null}</Empty></div>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>{t("devices.col.device")}</th><th>{t("devices.col.serial")}</th><th>{t("devices.col.status")}</th><th>{t("devices.col.maintenance")}</th><th>{t("devices.col.next")}</th>{info.organizations.length ? <th>{t("devices.col.place")}</th> : null}</tr></thead>
              <tbody>
                {data.items.map((d) => (
                  <tr key={d.id}>
                    <td><a href={`/portal/devices/${d.id}`} style={{ fontWeight: 600 }}>{d.manufacturerName} {d.modelName}</a>{d.reference ? <div className="muted small mono">{d.reference}</div> : null}</td>
                    <td className="mono">{d.serialNumber}</td>
                    <td><StatusPill kind="reg" value={d.registrationStatus} /></td>
                    <td>{d.registrationStatus === "APPROVED" ? <StatusPill kind="mnt" value={d.maintenanceStatus} /> : <span className="muted">—</span>}</td>
                    <td className="small">{fmtDay(d.nextMaintenanceAt, t.lang)}</td>
                    {info.organizations.length ? <td className="small">{d.organization ? <>{d.organization.name}{d.location ? <div className="muted">{d.location.name}{d.department ? ` · ${d.department.name}` : ""}</div> : null}</> : <span className="muted">{t("devices.personal")}</span>}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <PortalPagination page={page} pageCount={data.pageCount} onPage={setPage} />
        </>
      )}
    </>
  );
}

export default function DevicesPage() {
  return <Suspense><Inner /></Suspense>;
}
