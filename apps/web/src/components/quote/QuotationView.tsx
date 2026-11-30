"use client";
// Customer view of a quotation with accept / decline. Used in the portal and on the public link page.
import { useState } from "react";
import { fmtDay, useT } from "@/lib/portal-i18n";
import { Icon } from "../Icon";

export interface CustomerQuotation {
  id: string; reference: string; version: number; title: string; introText: string | null; status: string; locale: string;
  validUntil: string; sentAt: string | null; decidedAt: string | null; decisionName: string | null; expired: boolean; customerName: string;
  items: { description: string; quantity: number; unit: string; unitPriceCents: number; discountBp: number; vatRateBp: number }[];
  totals: { subtotalCents: number; vatCents: number; totalCents: number; vatByRate: { bp: number; base: number; vat: number }[] };
}

export function QuotationView({ q, pdfHref, onDecide }: { q: CustomerQuotation; pdfHref: string; onDecide: (body: { decision: string; name: string; note: string; agree: boolean }) => Promise<void> }) {
  const t = useT();
  const eur = (c: number) => new Intl.NumberFormat(t.lang === "en" ? "en-IE" : "nl-NL", { style: "currency", currency: "EUR" }).format(c / 100);
  const pct = (bp: number) => `${(bp / 100).toLocaleString(t.lang === "en" ? "en-GB" : "nl-NL")}%`;
  const [mode, setMode] = useState<"" | "ACCEPTED" | "DECLINED">("");
  const [f, setF] = useState({ name: q.customerName, note: "", agree: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const open = q.status === "SENT" && !q.expired && !done;

  const submit = async () => {
    setBusy(true); setError("");
    try { await onDecide({ decision: mode, ...f }); setDone(true); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <p className="muted small" style={{ marginBottom: 4 }}>{t("quo.reference")} <span className="mono">{q.reference}</span></p>
          <h1>{q.title || t("quo.title")}</h1>
          <p>{q.sentAt ? fmtDay(q.sentAt, t.lang) : ""} · {t("quo.validUntil")} <strong>{fmtDay(q.validUntil, t.lang)}</strong></p>
        </div>
        <a className="btn btn-secondary" href={pdfHref} target="_blank" rel="noopener"><Icon name="printer" />{t("quo.download")}</a>
      </div>
      {done ? <div className="alert alert-success" role="status"><Icon name="check" /><div>{t("quo.thanks")}</div></div> : null}
      {!done && q.status === "ACCEPTED" ? <div className="alert alert-success" role="status"><Icon name="check" /><div>{t("quo.accepted", { date: fmtDay(q.decidedAt, t.lang) })}</div></div> : null}
      {!done && q.status === "DECLINED" ? <div className="alert alert-info" role="status"><Icon name="info" /><div>{t("quo.declined", { date: fmtDay(q.decidedAt, t.lang) })}</div></div> : null}
      {q.status === "REVISED" ? <div className="alert alert-warning" role="status"><Icon name="alert" /><div>{t("quo.revised")}</div></div> : null}
      {q.status === "EXPIRED" || (q.status === "SENT" && q.expired) ? <div className="alert alert-warning" role="status"><Icon name="alert" /><div>{t("quo.expired")}</div></div> : null}

      <section className="card">
        {q.introText ? <p style={{ whiteSpace: "pre-wrap" }}>{q.introText}</p> : null}
        <div className="table-wrap" style={{ border: 0 }}>
          <table className="data">
            <thead><tr><th>{t("quo.description")}</th><th style={{ textAlign: "right" }}>{t("quo.qty")}</th><th style={{ textAlign: "right" }}>{t("quo.price")}</th><th style={{ textAlign: "right" }}>{t("quo.discount")}</th><th style={{ textAlign: "right" }}>{t("quo.amount")}</th></tr></thead>
            <tbody>{q.items.map((l, i) => {
              const gross = l.quantity * l.unitPriceCents;
              return (
                <tr key={i}>
                  <td style={{ whiteSpace: "pre-wrap" }}>{l.description}<div className="muted small">{pct(l.vatRateBp)} btw/VAT</div></td>
                  <td style={{ textAlign: "right" }}>{l.quantity} {t(`quo.unit.${l.unit}` as never)}</td>
                  <td style={{ textAlign: "right" }} className="mono">{eur(l.unitPriceCents)}</td>
                  <td style={{ textAlign: "right" }}>{l.discountBp ? pct(l.discountBp) : "—"}</td>
                  <td style={{ textAlign: "right" }} className="mono">{eur(gross - Math.round((gross * l.discountBp) / 10_000))}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
        <div style={{ marginLeft: "auto", maxWidth: 380, marginTop: 16 }}>
          <table className="data"><tbody>
            <tr><td>{t("quo.subtotal")}</td><td className="mono" style={{ textAlign: "right" }}>{eur(q.totals.subtotalCents)}</td></tr>
            {q.totals.vatByRate.map((r) => <tr key={r.bp}><td>{t("quo.vatOn", { rate: pct(r.bp), base: eur(r.base) })}</td><td className="mono" style={{ textAlign: "right" }}>{eur(r.vat)}</td></tr>)}
            <tr><td><strong>{t("quo.total")}</strong></td><td className="mono" style={{ textAlign: "right", fontWeight: 800, fontSize: "1.125rem" }}>{eur(q.totals.totalCents)}</td></tr>
          </tbody></table>
        </div>
      </section>

      {open ? (
        <section className="card">
          {error ? <div className="alert alert-danger" role="alert"><Icon name="alert" /><div>{error}</div></div> : null}
          {!mode ? (
            <div className="btn-row">
              <button className="btn btn-success" onClick={() => setMode("ACCEPTED")}><Icon name="check" />{t("quo.accept")}</button>
              <button className="btn btn-secondary" onClick={() => setMode("DECLINED")}>{t("quo.decline")}</button>
            </div>
          ) : (
            <div style={{ maxWidth: 560 }}>
              <h2>{mode === "ACCEPTED" ? t("quo.accept") : t("quo.decline")}</h2>
              <div className="field"><label htmlFor="qn">{t("quo.yourName")}</label><input id="qn" type="text" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" /></div>
              <div className="field"><label htmlFor="qm">{mode === "ACCEPTED" ? t("quo.note") : t("quo.declineNote")}</label><textarea id="qm" rows={3} maxLength={1000} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
              {mode === "ACCEPTED" ? <label className="check"><input type="checkbox" checked={f.agree} onChange={(e) => setF({ ...f, agree: e.target.checked })} />{t("quo.agree")}</label> : null}
              <div className="btn-row" style={{ marginTop: 12 }}>
                <button className={`btn ${mode === "ACCEPTED" ? "btn-success" : "btn-danger"}`} disabled={busy || f.name.trim().length < 2 || (mode === "ACCEPTED" && !f.agree)} onClick={() => void submit()}>{mode === "ACCEPTED" ? t("quo.accept") : t("quo.decline")}</button>
                <button className="btn btn-ghost" onClick={() => setMode("")}>{t("common.cancel")}</button>
              </div>
            </div>
          )}
        </section>
      ) : null}
    </>
  );
}
