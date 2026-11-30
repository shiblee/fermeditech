"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/admin-api";
import { useT } from "@/lib/portal-i18n";
import { Icon } from "@/components/Icon";
import { Empty, SkeletonRows } from "@/components/admin/ui";

interface Row { id: string; reference: string; status: string; destinationCountry: string; destinationCity: string; travelFrom: string; travelTo: string }

export default function PortalHoliday() {
  const t = useT();
  const [items, setItems] = useState<Row[] | null>(null);
  useEffect(() => { api("/portal/holiday").then((r) => setItems(r.items)); }, []);
  const d = (x: string) => new Date(x).toLocaleDateString(t.lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const country = (c: string) => new Intl.DisplayNames([t.lang], { type: "region" }).of(c) ?? c;
  const formHref = t.lang === "en" ? "/en/holiday-oxygen#aanvragen" : "/nl/vakantielevering#aanvragen";
  return (
    <>
      <div className="page-header"><div><h1>{t("hol.title")}</h1><p>{t("hol.intro")}</p></div><a className="btn btn-primary" href={formHref}><Icon name="plus" />{t("hol.new")}</a></div>
      {!items ? <SkeletonRows /> : items.length === 0 ? <div className="card"><Empty icon="plane" title={t("hol.empty")}><a className="btn btn-primary" href={formHref}>{t("hol.new")}</a></Empty></div> : (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>{t("hol.destination")}</th><th>{t("hol.period")}</th><th>{t("devices.col.status")}</th></tr></thead>
            <tbody>{items.map((h) => (
              <tr key={h.id}>
                <td><a href={`/portal/holiday/${h.id}`} style={{ fontWeight: 600 }}>{h.destinationCity}, {country(h.destinationCountry)}</a><div className="mono small muted">{h.reference}</div></td>
                <td className="small">{d(h.travelFrom)} – {d(h.travelTo)}</td>
                <td><span className="badge badge-info">{t(`hol.status.${h.status}` as never)}</span></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  );
}
