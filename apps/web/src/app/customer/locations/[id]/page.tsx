"use client";
// Customer portal → one branch: every repaired device there (date, product, serial number, running hours, work order).
import { use, useEffect, useState } from "react";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { fmtDay } from "@/lib/customer-portal";
import { Alert, SkeletonRows } from "@/components/admin/ui";
import { CustomerShell, type FileRef, type Portal } from "@/components/customer/CustomerShell";
import type { Location } from "../../jobs/[id]/page";

interface Repair { id: string; jobId: string; orderNumber: string; date: string | null; brand: string; model: string; serialNumber: string; runningHours: string; workOrder: FileRef | null }

function Overview({ id, t }: Portal & { id: string }) {
  const [data, setData] = useState<{ location: Location; repairs: Repair[] } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ location: Location; repairs: Repair[] }>(`/customer/locations/${id}`).then(setData).catch((e) => setError(e instanceof ApiError && e.status === 404 ? t("notFound") : errorText(e)));
  }, [id, t]);
  if (error) return <><p><a href="/customer/locations">← {t("navLocations")}</a></p><Alert tone="danger">{error}</Alert></>;
  if (!data) return <SkeletonRows rows={8} />;
  const l = data.location;

  return (
    <>
      <p style={{ margin: "0 0 8px" }}><a href="/customer/locations">← {t("navLocations")}</a></p>
      <div className="page-header">
        <div>
          <h1 style={{ marginBottom: 4 }}>{t("repairsAt", { name: l.name })}</h1>
          <p className="muted" style={{ margin: 0 }}>{[l.address, [l.postcode, l.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")}</p>
        </div>
      </div>
      <section className="card">
        {!data.repairs.length ? <p className="muted">{t("noRepairsHere")}</p> : (
          <div className="table-wrap" role="region" aria-label={t("overview")} tabIndex={0}>
            <table className="data">
              <thead><tr><th>{t("date")}</th><th>{t("product")}</th><th>{t("quantity")}</th><th>{t("serialNumber")}</th><th>{t("runningHours")}</th><th>{t("workOrder")}</th></tr></thead>
              <tbody>
                {data.repairs.map((r) => (
                  <tr key={r.id}>
                    <td><a href={`/customer/jobs/${r.jobId}`}>{fmtDay(r.date)}</a>{r.orderNumber ? <div className="small muted">#{r.orderNumber}</div> : null}</td>
                    <td><strong>{[r.brand, r.model].filter(Boolean).join(" ")}</strong></td>
                    <td>1</td>
                    <td>{r.serialNumber || "—"}</td>
                    <td>{r.runningHours || "—"}</td>
                    <td>{r.workOrder ? <a className="btn btn-secondary btn-sm" href={`${r.workOrder.url}?download=1`} download={r.workOrder.name}>{t("downloadWorkOrder")}</a> : <span className="small muted">{t("notAvailable")}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

export default function CustomerLocation({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <CustomerShell>{(p) => <Overview {...p} id={id} />}</CustomerShell>;
}
