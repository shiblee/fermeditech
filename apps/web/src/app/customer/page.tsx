"use client";
// Customer portal home: repaired devices per brand and every repair round per branch (search, filter, sort).
import { useEffect, useMemo, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { fmtDay, INVOICE_TONE, STATUS_TONE } from "@/lib/customer-portal";
import { Alert, Empty, Select, SkeletonRows } from "@/components/admin/ui";
import { CustomerShell, type Portal } from "@/components/customer/CustomerShell";

export interface JobRow {
  id: string; orderNumber: string; status: string; invoiceStatus: string; location: { id: string; name: string } | null;
  pickupDate: string | null; deliveryDate: string | null; contactName: string; contactPhone: string; itemCount: number; brands: string[];
}
interface Dashboard { brands: { brand: string; count: number }[]; totals: { jobs: number; devices: number; openInvoices: number; inProgress: number }; jobs: JobRow[] }
type SortKey = "branch" | "pickup" | "delivery" | "count" | "contact" | "invoice";

function Home({ me, t }: Portal) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [branch, setBranch] = useState("");
  const [invoice, setInvoice] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "pickup", dir: -1 });
  useEffect(() => { api<Dashboard>("/customer/dashboard").then(setData).catch((e) => setError(errorText(e))); }, []);

  const branches = useMemo(() => [...new Map((data?.jobs ?? []).filter((j) => j.location).map((j) => [j.location!.id, j.location!.name])).entries()].sort((a, b) => a[1].localeCompare(b[1], "nl")), [data]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const val = (j: JobRow): string | number => ({ branch: me.personal ? j.orderNumber : j.location?.name ?? "", pickup: j.pickupDate ?? "", delivery: j.deliveryDate ?? "", count: j.itemCount, contact: j.contactName, invoice: j.invoiceStatus })[sort.key];
    return (data?.jobs ?? [])
      .filter((j) => !branch || j.location?.id === branch)
      .filter((j) => !invoice || j.invoiceStatus === invoice)
      .filter((j) => !needle || [j.location?.name, j.orderNumber, j.contactName, ...j.brands].some((s) => s?.toLowerCase().includes(needle)))
      .sort((a, b) => { const x = val(a), y = val(b); return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "nl", { numeric: true })) * sort.dir; });
  }, [data, q, branch, invoice, sort]);

  const Th = ({ k, children }: { k: SortKey; children: string }) => (
    <th aria-sort={sort.key === k ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" className="link-button" style={{ font: "inherit", color: "inherit", background: "none", border: 0, padding: 0, cursor: "pointer" }} title={t("sortBy", { col: children })}
        onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (s.dir === 1 ? -1 : 1) : 1 }))}>
        {children}{sort.key === k ? (sort.dir === 1 ? " ▲" : " ▼") : ""}
      </button>
    </th>
  );

  return (
    <>
      <div className="page-header">
        <div>
          <h1>{t("welcome", { name: me.organization?.name ?? me.user.name })}</h1>
          {me.location ? <p className="muted" style={{ margin: 0 }}>{t("branchOnly", { name: me.location.name })}</p> : null}
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : !data ? <SkeletonRows rows={8} /> : (
        <>
          {/* All figures in one row: the totals, then the repaired devices per brand (scrolls sideways when there are many). */}
          <div className="grid" role="list" aria-label={t("repairsPerBrand")}
            style={{ gridAutoFlow: "column", gridAutoColumns: "minmax(150px, 1fr)", overflowX: "auto", paddingBottom: 4, marginBottom: 16 }}>
            {([["totalJobs", data.totals.jobs], ["totalDevices", data.totals.devices], ["inProgress", data.totals.inProgress], ["openInvoices", data.totals.openInvoices]] as const).map(([k, v]) => (
              <div key={k} role="listitem" className="card kpi"><span className="value">{v}</span><span className="label">{t(k)}</span></div>
            ))}
            {data.brands.map((b) => (
              <div key={b.brand} role="listitem" className="card kpi" style={{ background: "var(--color-surface-alt, #f6f8fb)" }}>
                <span className="value">{b.count}</span><span className="label">{b.brand} · {t("devices")}</span>
              </div>
            ))}
          </div>

          <section className="card">
            <h2 style={{ marginTop: 0, fontSize: "1.125rem" }}>{t("jobs")}</h2>
            {!data.jobs.length ? <Empty icon="wrench" title={t("noJobs")}>{t("noJobsText")}</Empty> : (
              <>
                <div className="btn-row" style={{ flexWrap: "wrap", alignItems: "stretch", gap: 8, marginBottom: 12 }}>
                  <input type="search" aria-label={t("search")} placeholder={t(me.personal ? "searchPlaceholderPersonal" : "searchPlaceholder")} value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: "1 1 260px", width: "auto", minWidth: 0 }} />
                  {branches.length > 1 ? (
                    <Select keepOrder style={{ flex: "0 1 220px", width: "auto", minWidth: 160 }} aria-label={t("branch")} value={branch} onChange={(e) => setBranch(e.target.value)}>
                      <option value="">{t("allBranches")}</option>
                      {branches.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                    </Select>
                  ) : null}
                  <Select keepOrder style={{ flex: "0 1 220px", width: "auto", minWidth: 160 }} aria-label={t("invoice")} value={invoice} onChange={(e) => setInvoice(e.target.value)}>
                    <option value="">{t("allInvoices")}</option>
                    {(["OPEN", "PAID", "NONE"] as const).map((s) => <option key={s} value={s}>{t(`invoice.${s}`)}</option>)}
                  </Select>
                </div>
                {!rows.length ? <p className="muted">{t("noMatch")}</p> : (
                  <div className="table-wrap" role="region" aria-label={t("jobs")} tabIndex={0}>
                    <table className="data">
                      <thead><tr>
                        <Th k="branch">{me.personal ? t("orderNumber") : t("branch")}</Th><Th k="pickup">{t("pickupDate")}</Th><Th k="delivery">{t("deliveryDate")}</Th>
                        <Th k="count">{t("quantity")}</Th><Th k="contact">{t("contactPerson")}</Th><Th k="invoice">{t("invoice")}</Th><th>{t("status")}</th><th><span className="visually-hidden">{t("details")}</span></th>
                      </tr></thead>
                      <tbody>
                        {rows.map((j) => (
                          <tr key={j.id}>
                            <td>{me.personal
                              ? <a href={`/customer/jobs/${j.id}`}><strong>{j.orderNumber ? `#${j.orderNumber}` : t("details")}</strong></a>
                              : <><a href={`/customer/jobs/${j.id}`}><strong>{j.location?.name ?? "—"}</strong></a>{j.orderNumber ? <div className="small muted">#{j.orderNumber}</div> : null}</>}</td>
                            <td>{fmtDay(j.pickupDate)}</td>
                            <td>{fmtDay(j.deliveryDate)}</td>
                            <td>{j.itemCount}</td>
                            <td>{j.contactName || <span className="muted">{t("unknown")}</span>}</td>
                            <td><span className={`badge ${INVOICE_TONE[j.invoiceStatus] ?? "badge-neutral"}`}>{t(`invoice.${j.invoiceStatus}` as "invoice.OPEN")}</span></td>
                            <td><span className={`badge ${STATUS_TONE[j.status] ?? "badge-neutral"}`}>{t(`status.${j.status}` as "status.PLANNED")}</span></td>
                            <td><a className="btn btn-secondary btn-sm" href={`/customer/jobs/${j.id}`}>{t("details")}</a></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}

export default function CustomerHome() {
  return <CustomerShell>{(p) => <Home {...p} />}</CustomerShell>;
}
