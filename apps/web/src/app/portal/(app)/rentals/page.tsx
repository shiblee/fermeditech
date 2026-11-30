"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/admin-api";
import { useT } from "@/lib/portal-i18n";
import { Icon } from "@/components/Icon";
import { Empty, SkeletonRows } from "@/components/admin/ui";

interface Row { id: string; reference: string; status: string; startsAt: string; lastDay: string; products: string[] }
const TONE: Record<string, string> = { REQUESTED: "info", QUOTED: "warning", CONFIRMED: "info", OUT: "success", EXTENDED: "success", RETURNED: "neutral", INSPECTED: "neutral", DAMAGE_REPORTED: "warning", CLOSED: "neutral", CANCELLED: "neutral" };

export default function PortalRentals() {
  const t = useT();
  const [items, setItems] = useState<Row[] | null>(null);
  useEffect(() => { api("/portal/rentals").then((r) => setItems(r.items)); }, []);
  const d = (x: string) => new Date(x).toLocaleDateString(t.lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return (
    <>
      <div className="page-header"><div><h1>{t("rnt.title")}</h1><p>{t("rnt.intro")}</p></div><a className="btn btn-primary" href="/portal/rentals/new"><Icon name="plus" />{t("rnt.new")}</a></div>
      {!items ? <SkeletonRows /> : items.length === 0 ? <div className="card"><Empty icon="truck" title={t("rnt.empty")}><a className="btn btn-primary" href="/portal/rentals/new">{t("rnt.new")}</a></Empty></div> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>{t("rnt.product")}</th><th>{t("rnt.period")}</th><th>{t("devices.col.status")}</th></tr></thead>
            <tbody>{items.map((r) => (
              <tr key={r.id}>
                <td><a href={`/portal/rentals/${r.id}`} style={{ fontWeight: 600 }}>{r.products.join(", ")}</a><div className="mono small muted">{r.reference}</div></td>
                <td className="small">{d(r.startsAt)} – {d(r.lastDay)}</td>
                <td><span className={`badge badge-${TONE[r.status] ?? "neutral"}`}>{t(`rnt.status.${r.status}` as never)}</span></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
