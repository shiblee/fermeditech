"use client";
import { use, useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { fmtDateTime, useT } from "@/lib/portal-i18n";
import { Alert, SkeletonRows, useToast } from "@/components/admin/ui";

interface D { id: string; reference: string; status: string; startsAt: string; lastDay: string; deliveryMethod: string; deliveryAddress: Record<string, string> | null; customerNotes: string | null; items: { product: string }[]; history: { id: string; toStatus: string; note: string | null; createdAt: string }[]; quotations: { id: string; reference: string; status: string; totalCents: number }[]; canCancel: boolean }

export default function PortalRental({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useT();
  const toast = useToast();
  const [r, setR] = useState<D | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api<D>(`/portal/rentals/${id}`).then(setR).catch((e) => setError(errorText(e))), [id]);
  useEffect(() => { void load(); }, [load]);
  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!r) return <SkeletonRows rows={6} />;
  const d = (x: string) => new Date(x).toLocaleDateString(t.lang === "en" ? "en-GB" : "nl-NL", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const eur = (c: number) => new Intl.NumberFormat(t.lang === "en" ? "en-IE" : "nl-NL", { style: "currency", currency: "EUR" }).format(c / 100);
  const a = r.deliveryAddress ?? {};
  return (
    <>
      <p className="small"><a href="/portal/rentals">← {t("rnt.title")}</a></p>
      <div className="page-header"><div><h1>{r.items.map((i) => i.product).join(", ")}</h1><p className="mono">{r.reference}</p></div><span className="badge badge-info">{t(`rnt.status.${r.status}` as never)}</span></div>
      <div className="split">
        <div>
          <section className="card">
            <dl className="facts">
              <dt>{t("rnt.period")}</dt><dd>{d(r.startsAt)} – {d(r.lastDay)}</dd>
              <dt>{t("svc.where")}</dt><dd>{r.deliveryMethod === "DELIVERY" ? `${a.street ?? ""}, ${a.postalCode ?? ""} ${a.city ?? ""}` : t("rnt.pickup")}</dd>
              {r.customerNotes ? <><dt>{t("rnt.notes")}</dt><dd>{r.customerNotes}</dd></> : null}
            </dl>
          </section>
          <section className="card">
            <h2>{t("svc.history")}</h2>
            <ol className="timeline">{r.history.map((h) => <li key={h.id}><div><strong>{t(`rnt.status.${h.toStatus}` as never)}</strong></div><div className="meta">{fmtDateTime(h.createdAt, t.lang)}</div>{h.note && !h.note.startsWith("Requested via") ? <div className="note">{h.note}</div> : null}</li>)}</ol>
          </section>
        </div>
        <aside>
          {r.quotations.length ? (
            <section className="card"><h2>{t("quo.title")}</h2><ul className="list-plain">{r.quotations.map((q) => <li key={q.id}><a href={`/portal/quotations/${q.id}`}>{q.reference}</a><span className="small">{eur(q.totalCents)}</span></li>)}</ul></section>
          ) : null}
          {r.canCancel ? <section className="card"><button className="btn btn-ghost" style={{ width: "100%" }} onClick={async () => {
            if (!confirm(t("rnt.confirmCancel"))) return;
            try { await api(`/portal/rentals/${id}/cancel`, { body: {} }); toast(t("common.saved")); void load(); } catch (e) { toast(errorText(e), true); }
          }}>{t("rnt.cancel")}</button></section> : null}
        </aside>
      </div>
    </>
  );
}
