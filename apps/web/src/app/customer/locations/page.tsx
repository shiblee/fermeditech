"use client";
// Customer portal → branches (vestigingen): address and contacts of each branch, with its repair overview.
import { useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { Alert, Empty, SkeletonRows } from "@/components/admin/ui";
import { CustomerShell, type Portal } from "@/components/customer/CustomerShell";
import type { Location } from "../jobs/[id]/page";

type Row = Location & { jobs: number; devices: number };

function Locations({ t }: Portal) {
  const [items, setItems] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => { api<{ items: Row[] }>("/customer/locations").then((r) => setItems(r.items)).catch((e) => setError(errorText(e))); }, []);
  const needle = q.trim().toLowerCase();
  const rows = (items ?? []).filter((l) => !needle || [l.name, l.city, l.address, l.contactName].some((s) => s.toLowerCase().includes(needle)));

  return (
    <>
      <div className="page-header"><div><h1>{t("navLocations")}</h1></div></div>
      {error ? <Alert tone="danger">{error}</Alert> : !items ? <SkeletonRows rows={8} /> : !items.length ? <Empty icon="mapPin" title={t("navLocations")} /> : (
        <>
          {items.length > 4 ? <input type="search" aria-label={t("search")} placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} style={{ width: "100%", maxWidth: 360, minHeight: 40, marginBottom: 12 }} /> : null}
          <div className="grid grid-3">
            {rows.map((l) => (
              <article key={l.id} className="card" style={{ display: "grid", gap: 6, alignContent: "start" }}>
                <h2 style={{ margin: 0, fontSize: "1.125rem" }}>{l.name}</h2>
                <p className="small" style={{ margin: 0 }}>{l.address}{l.address ? <br /> : null}{[l.postcode, l.city].filter(Boolean).join(" ")}</p>
                <dl className="inquiry-facts small" style={{ margin: 0 }}>
                  {l.contactName ? <div><dt>{t("contactPerson")}</dt><dd>{l.contactName}</dd></div> : null}
                  {l.phone ? <div><dt>{t("phone")}</dt><dd><a href={`tel:${l.phone.replace(/[^\d+]/g, "")}`}>{l.phone}</a></dd></div> : null}
                  {l.email ? <div><dt>{t("email")}</dt><dd><a href={`mailto:${l.email}`}>{l.email}</a></dd></div> : null}
                  {l.facilityManager ? <div><dt>{t("facilityManager")}</dt><dd>{l.facilityManager}</dd></div> : null}
                </dl>
                <p className="small muted" style={{ margin: 0 }}>{l.jobs} {t("repairs")} · {l.devices} {t("devices")}</p>
                <a className="btn btn-secondary btn-sm" style={{ justifySelf: "start" }} href={`/customer/locations/${l.id}`}>{t("overview")}</a>
              </article>
            ))}
          </div>
        </>
      )}
    </>
  );
}

export default function CustomerLocations() {
  return <CustomerShell>{(p) => <Locations {...p} />}</CustomerShell>;
}
