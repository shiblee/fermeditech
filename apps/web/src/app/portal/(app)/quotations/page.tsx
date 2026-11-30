"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/admin-api";
import { fmtDay, useT } from "@/lib/portal-i18n";
import { Empty, SkeletonRows } from "@/components/admin/ui";

interface Row { id: string; reference: string; title: string; status: string; totalCents: number; validUntil: string; sentAt: string | null; expired: boolean }
const TONE: Record<string, string> = { SENT: "warning", ACCEPTED: "success", DECLINED: "neutral", EXPIRED: "neutral", REVISED: "neutral" };

export default function PortalQuotations() {
  const t = useT();
  const [items, setItems] = useState<Row[] | null>(null);
  useEffect(() => { api("/portal/quotations").then((r) => setItems(r.items)); }, []);
  const eur = (c: number) => new Intl.NumberFormat(t.lang === "en" ? "en-IE" : "nl-NL", { style: "currency", currency: "EUR" }).format(c / 100);
  return (
    <>
      <div className="page-header"><div><h1>{t("quo.title")}</h1><p>{t("quo.intro")}</p></div></div>
      {!items ? <SkeletonRows /> : items.length === 0 ? <div className="card"><Empty icon="clipboard" title={t("quo.empty")} /></div> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>{t("quo.title")}</th><th style={{ textAlign: "right" }}>{t("quo.total")}</th><th>{t("devices.col.status")}</th><th>{t("quo.validUntil")}</th></tr></thead>
            <tbody>{items.map((q) => {
              const status = q.status === "SENT" && q.expired ? "EXPIRED" : q.status;
              return (
                <tr key={q.id}>
                  <td><a href={`/portal/quotations/${q.id}`} style={{ fontWeight: 600 }}>{q.title || q.reference}</a><div className="mono small muted">{q.reference}</div></td>
                  <td className="mono" style={{ textAlign: "right" }}>{eur(q.totalCents)}</td>
                  <td><span className={`badge badge-${TONE[status] ?? "neutral"}`}>{t(`quo.status.${status}` as never)}</span></td>
                  <td className="small">{fmtDay(q.validUntil, t.lang)}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
