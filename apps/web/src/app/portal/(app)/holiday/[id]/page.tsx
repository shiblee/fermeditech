"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { fmtDateTime, useT } from "@/lib/portal-i18n";
import { Icon } from "@/components/Icon";
import { Alert, SkeletonRows, useToast } from "@/components/admin/ui";
import { usePortal } from "@/components/portal/PortalShell";

interface D {
  id: string; reference: string; status: string; destinationCountry: string; destinationCity: string; destinationAddress: Record<string, string>; travelFrom: string; travelTo: string;
  history: { id: string; toStatus: string; note: string | null; createdAt: string }[]; schedules: { id: string; kind: string; plannedAt: string; doneAt: string | null }[];
  documents: { id: string; kind: string; locale: string; createdAt: string }[]; quotations: { id: string; reference: string; status: string; totalCents: number }[]; canCancel: boolean;
}

export default function PortalHolidayDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const toast = useToast();
  const { info } = usePortal();
  const [h, setH] = useState<D | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api<D>(`/portal/holiday/${id}`).then(setH).catch((e) => setError(errorText(e))), [id]);
  useEffect(() => { void load(); }, [load]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!h) return <SkeletonRows rows={6} />;
  const d = (x: string) => new Date(x).toLocaleDateString(t.lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const country = new Intl.DisplayNames([t.lang], { type: "region" }).of(h.destinationCountry) ?? h.destinationCountry;
  const eur = (c: number) => new Intl.NumberFormat(t.lang === "en" ? "en-IE" : "nl-NL", { style: "currency", currency: "EUR" }).format(c / 100);
  return (
    <>
      <p className="small"><a href="/portal/holiday">← {t("hol.title")}</a></p>
      <div className="page-header"><div><h1>{h.destinationCity}, {country}</h1><p className="mono">{h.reference}</p></div><span className="badge badge-info">{t(`hol.status.${h.status}` as never)}</span></div>
      <div className="split">
        <div>
          <section className="card">
            <dl className="facts">
              <dt>{t("hol.period")}</dt><dd>{d(h.travelFrom)} – {d(h.travelTo)}</dd>
              <dt>{t("hol.destination")}</dt><dd>{[h.destinationAddress.accommodationName, h.destinationAddress.street, h.destinationCity, country].filter(Boolean).join(", ")}</dd>
            </dl>
          </section>
          {h.documents.length ? (
            <section className="card">
              <h2>{t("hol.documents")}</h2>
              <p className="small muted">{t("hol.documentsHint")}</p>
              <ul className="list-plain">{h.documents.map((x) => <li key={x.id}><a href={`/api/portal/holiday/${id}/documents/${x.id}`} target="_blank" rel="noopener"><Icon name="book" /> {t(`hol.doc.${x.kind}` as never)} ({x.locale.toUpperCase()})</a></li>)}</ul>
            </section>
          ) : null}
          <section className="card">
            <h2>{t("svc.history")}</h2>
            <ol className="timeline">{h.history.map((x) => <li key={x.id}><div><strong>{t(`hol.status.${x.toStatus}` as never)}</strong></div><div className="meta">{fmtDateTime(x.createdAt, t.lang)}</div>{x.note && !x.note.startsWith("Received via") ? <div className="note">{x.note}</div> : null}</li>)}</ol>
          </section>
        </div>
        <aside>
          <section className="card">
            <h2>{t("hol.planning")}</h2>
            {h.schedules.length ? <ul className="list-plain">{h.schedules.map((s) => <li key={s.id}><span>{t(s.kind === "DELIVERY" ? "hol.delivery" : "hol.collection")}</span><span className="small">{fmtDateTime(s.plannedAt, t.lang)}{s.doneAt ? " ✓" : ""}</span></li>)}</ul> : <p className="muted small">—</p>}
          </section>
          {h.quotations.length ? <section className="card"><h2>{t("quo.title")}</h2><ul className="list-plain">{h.quotations.map((q) => <li key={q.id}><a href={`/portal/quotations/${q.id}`}>{q.reference}</a><span className="small">{eur(q.totalCents)}</span></li>)}</ul></section> : null}
          <section className="card">
            <h2>{t("overview.help")}</h2>
            {info.contact.emergencyPhone ? <a className="btn btn-secondary" style={{ width: "100%" }} href={`tel:${info.contact.emergencyPhone.replace(/[^+0-9]/g, "")}`}><Icon name="phone" />24/7: {info.contact.emergencyPhone}</a> : null}
            {h.canCancel ? <button className="btn btn-ghost" style={{ width: "100%", marginTop: 12 }} onClick={async () => {
              if (!confirm(t("hol.confirmCancel"))) return;
              try { await api(`/portal/holiday/${id}/cancel`, { body: {} }); toast(t("common.saved")); void load(); } catch (e) { toast(errorText(e), true); }
            }}>{t("hol.cancel")}</button> : null}
          </section>
        </aside>
      </div>
    </>
  );
}
