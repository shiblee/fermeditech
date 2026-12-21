"use client";
// Customer portal → one repair round: branch details, the repaired devices with the work performed, the loan
// equipment, and the work order, invoice and loan terms to download.
import { use, useEffect, useState } from "react";
import { api, ApiError, errorText } from "@/lib/admin-api";
import { fmtDay, INVOICE_TONE, STATUS_TONE } from "@/lib/customer-portal";
import { Alert, Empty, SkeletonRows, Tabs } from "@/components/admin/ui";
import { SortTh, sortRows, useSort } from "@/components/admin/sort";
import { CustomerShell, FileButton, type FileRef, type Portal } from "@/components/customer/CustomerShell";

const STATUSES = ["PLANNED", "PICKED_UP", "IN_REPAIR", "DELIVERED"] as const;

export interface Location { id: string; name: string; address: string; postcode: string; city: string; contactName: string; phone: string; email: string; facilityManager: string }
interface Job {
  id: string; orderNumber: string; status: string; invoiceStatus: string; pickupDate: string | null; deliveryDate: string | null;
  contactName: string; contactPhone: string; itemCount: number; notes: string; location: Location | null;
  workOrder: FileRef | null; invoice: FileRef | null; loanTerms: FileRef | null; repairInvoice?: FileRef | null; loanInvoice?: FileRef | null;
  items: { id: string; brand: string; model: string; serialNumber: string; runningHours: string; workPerformed: string; photo: FileRef | null }[];
  loans: { id: string; brand: string; model: string; serialNumber: string; deliveredOn: string | null; returnedOn: string | null; notes: string }[];
}

function Detail({ id, t }: Portal & { id: string }) {
  const [job, setJob] = useState<Job | null>(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const s = useSort();
  const [tab, setTab] = useState("repairs");
  useEffect(() => {
    api<Job>(`/customer/jobs/${id}`).then(setJob).catch((e) => setError(e instanceof ApiError && e.status === 404 ? t("notFound") : errorText(e)));
  }, [id, t]);

  if (error) return <><p><a href="/customer">← {t("back")}</a></p><Alert tone="danger">{error}</Alert></>;
  if (!job) return <SkeletonRows rows={8} />;
  const l = job.location;
  const changeStatus = async (status: string) => {
    const before = job.status;
    setJob({ ...job, status }); setSaving(true); setNote("");
    try {
      await api(`/customer/jobs/${job.id}/status`, { method: "PUT", body: { status } });
      setNote(t("statusSaved"));
    } catch (e) {
      setJob({ ...job, status: before }); setNote(errorText(e));
    } finally { setSaving(false); }
  };
  const fact = (label: string, value: React.ReactNode) => <div><dt>{label}</dt><dd>{value || "—"}</dd></div>;

  return (
    <>
      <p style={{ margin: "0 0 8px" }}><a href="/customer">← {t("back")}</a></p>
      <div className="page-header">
        <div>
          <h1 style={{ marginBottom: 4 }}>{l ? l.name : job.orderNumber ? `${t("orderNumber")} #${job.orderNumber}` : t("details")}</h1>
          {l && job.orderNumber ? <p className="muted" style={{ margin: 0 }}>{t("orderNumber")} #{job.orderNumber}</p> : null}
        </div>
        <div className="btn-row">
          <label className="visually-hidden" htmlFor="job-status">{t("changeStatus")}</label>
          <select id="job-status" value={job.status} disabled={saving} title={t("changeStatus")}
            className={`status-select ${STATUS_TONE[job.status] ?? "badge-neutral"}`} onChange={(e) => changeStatus(e.target.value)}>
            {STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}` as "status.PLANNED")}</option>)}
          </select>
          <span className={`badge ${INVOICE_TONE[job.invoiceStatus] ?? "badge-neutral"}`}>{t("invoice")}: {t(`invoice.${job.invoiceStatus}` as "invoice.OPEN")}</span>
        </div>
      </div>

      {note ? <p role="status" className="small" style={{ margin: "-4px 0 12px", color: "var(--color-text-muted)" }}>{note}</p> : null}
      <div className="split" style={{ marginBottom: 16 }}>
        <section className="card">
          <dl className="inquiry-facts">
            {fact(t("pickupDate"), fmtDay(job.pickupDate))}
            {fact(t("deliveryDate"), fmtDay(job.deliveryDate))}
            {fact(t("contactPerson"), job.contactName || l?.contactName)}
            {fact(t("phone"), (job.contactPhone || l?.phone) ? <a href={`tel:${(job.contactPhone || l?.phone || "").replace(/[^\d+]/g, "")}`}>{job.contactPhone || l?.phone}</a> : "")}
            {l ? <>
              {fact(t("facilityManager"), l.facilityManager)}
              {fact(t("email"), l.email ? <a href={`mailto:${l.email}`}>{l.email}</a> : "")}
              {fact(t("address"), [l.address, [l.postcode, l.city].filter(Boolean).join(" ")].filter(Boolean).join(", "))}
            </> : null}
          </dl>
          {job.notes ? <><h3 style={{ fontSize: "1rem" }}>{t("notes")}</h3><p style={{ whiteSpace: "pre-line" }}>{job.notes}</p></> : null}
        </section>
        <aside style={{ display: "grid", gap: 16, alignContent: "start" }}>
          {job.workOrder ? (
            <section className="card">
              <h2 style={{ fontSize: "1.0625rem", marginTop: 0 }}>{t("workOrder")}</h2>
              <FileButton file={job.workOrder} label={t("downloadWorkOrder")} empty={t("notAvailable")} />
            </section>
          ) : null}
          {/* The invoices made by Fermeditech: repair, and loan equipment when loan devices were supplied. */}
          <section className="card" style={{ display: "grid", gap: 10 }}>
            <h2 style={{ fontSize: "1.0625rem", margin: 0 }}>{t("invoices")}</h2>
            {job.repairInvoice || job.loanInvoice || job.invoice ? <>
              {job.repairInvoice ? <FileButton file={job.repairInvoice} label={t("repairInvoice")} empty="" /> : null}
              {job.loanInvoice ? <FileButton file={job.loanInvoice} label={t("loanInvoice")} empty="" /> : null}
              {job.invoice ? <FileButton file={job.invoice} label={t("downloadInvoice")} empty="" /> : null}
            </> : <p className="muted" style={{ margin: 0 }}>{t("notAvailable")}</p>}
          </section>
        </aside>
      </div>

      <Tabs label={t("tabRepairs")} active={tab} onChange={setTab} tabs={[{ id: "repairs", label: `${t("tabRepairs")} (${job.items.length})` }, { id: "loans", label: `${t("tabLoans")} (${job.loans.length})` }]} />
      {tab === "repairs" ? (
        !job.items.length ? <Empty icon="wrench" title={t("noDevices")} /> : (
          <div className="grid grid-3">
            {job.items.map((it) => (
              <article key={it.id} className="card" style={{ display: "grid", gap: 8, alignContent: "start" }}>
                {it.photo ? <img src={it.photo.url} alt={`${it.brand} ${it.model}`} loading="lazy" style={{ width: "100%", height: 180, objectFit: "contain", background: "#fff", borderRadius: 8, border: "1px solid var(--color-border)" }} /> : null}
                <h3 style={{ margin: 0, fontSize: "1.0625rem" }}>{[it.brand, it.model].filter(Boolean).join(" ")}</h3>
                <dl className="inquiry-facts" style={{ margin: 0 }}>
                  {fact(t("serialNumber"), it.serialNumber)}
                  {fact(t("runningHours"), it.runningHours)}
                </dl>
                {it.workPerformed ? <div><strong className="small">{t("workPerformed")}</strong><p className="small" style={{ whiteSpace: "pre-line", margin: "4px 0 0" }}>{it.workPerformed}</p></div> : null}
              </article>
            ))}
          </div>
        )
      ) : (
        <section className="card">
          {!job.loans.length ? <p>{t("noLoans")}</p> : (
            <div className="table-wrap" role="region" aria-label={t("tabLoans")} tabIndex={0}>
              <table className="data">
                <thead><tr><SortTh s={s} k="product">{t("product")}</SortTh><SortTh s={s} k="serial">{t("serialNumber")}</SortTh><SortTh s={s} k="delivered">{t("deliveredOn")}</SortTh><SortTh s={s} k="returned">{t("returnedOn")}</SortTh><SortTh s={s} k="notes">{t("notes")}</SortTh></tr></thead>
                <tbody>
                  {sortRows(job.loans, s.sort, { product: (x) => [x.brand, x.model].filter(Boolean).join(" "), serial: (x) => x.serialNumber, delivered: (x) => x.deliveredOn, returned: (x) => x.returnedOn, notes: (x) => x.notes }).map((x) => (
                    <tr key={x.id}>
                      <td><strong>{[x.brand, x.model].filter(Boolean).join(" ")}</strong></td>
                      <td>{x.serialNumber || "—"}</td>
                      <td>{fmtDay(x.deliveredOn)}</td>
                      <td>{x.returnedOn ? fmtDay(x.returnedOn) : <span className="badge badge-warning">{t("notReturned")}</span>}</td>
                      <td className="small">{x.notes || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <h3 style={{ fontSize: "1rem" }}>{t("loanTerms")}</h3>
          <FileButton file={job.loanTerms} label={t("downloadLoanTerms")} empty={t("notAvailable")} />
        </section>
      )}
    </>
  );
}

export default function CustomerJob({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <CustomerShell>{(p) => <Detail {...p} id={id} />}</CustomerShell>;
}
