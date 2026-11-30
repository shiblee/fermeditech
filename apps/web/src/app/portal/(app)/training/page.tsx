"use client";
import { useCallback, useEffect, useState } from "react";
import { api, errorText } from "@/lib/admin-api";
import { fmtDateTime, fmtDay, useT } from "@/lib/portal-i18n";
import { Icon } from "@/components/Icon";
import { Empty, SkeletonRows, useToast } from "@/components/admin/ui";

interface B { id: string; reference: string; status: string; kind: string; course: string; session: { startsAt: string; location: string | null } | null; canCancel: boolean; participants: { id: string; name: string; attended: boolean; passed: boolean; certificate: { id: string; number: string; validUntil: string | null; verifyUrl: string } | null }[] }

export default function PortalTraining() {
  const t = useT();
  const toast = useToast();
  const [items, setItems] = useState<B[] | null>(null);
  const load = useCallback(() => api("/portal/training").then((r) => setItems(r.items)), []);
  useEffect(() => { void load(); }, [load]);
  const catalogue = t.lang === "en" ? "/en/services/training#trainingen" : "/nl/diensten/trainingen#trainingen";
  return (
    <>
      <div className="page-header"><div><h1>{t("trn.title")}</h1><p>{t("trn.intro")}</p></div><a className="btn btn-primary" href={catalogue}><Icon name="graduation" />{t("trn.browse")}</a></div>
      {!items ? <SkeletonRows /> : items.length === 0 ? <div className="card"><Empty icon="graduation" title={t("trn.empty")}><a className="btn btn-primary" href={catalogue}>{t("trn.browse")}</a></Empty></div> : items.map((b) => (
        <section key={b.id} className="card">
          <div className="card-head">
            <div><h2 style={{ marginBottom: 4 }}>{b.course}</h2><p className="small muted" style={{ margin: 0 }}><span className="mono">{b.reference}</span> · {b.session ? `${fmtDateTime(b.session.startsAt, t.lang)}${b.session.location ? ` · ${b.session.location}` : ""}` : t("trn.dateTbd")}</p></div>
            <span className={`badge badge-${b.status === "CONFIRMED" ? "success" : b.status === "WAITLISTED" ? "warning" : "info"}`}>{t(`trn.status.${b.status}` as never)}</span>
          </div>
          <ul className="list-plain">
            {b.participants.map((p) => (
              <li key={p.id}>
                <span>{p.name}{p.attended ? <span className="small muted"> · {t("trn.attended")}</span> : null}</span>
                {p.certificate ? (
                  <span className="btn-row">
                    <a className="btn btn-secondary btn-sm" href={`/api/portal/training/certificates/${p.certificate.id}`} target="_blank" rel="noopener"><Icon name="award" />{t("trn.certificate")} {p.certificate.number}</a>
                    <a className="btn btn-ghost btn-sm" href={p.certificate.verifyUrl} target="_blank" rel="noopener">{t("trn.verify")}</a>
                    {p.certificate.validUntil ? <span className="small muted">{t("quo.validUntil")} {fmtDay(p.certificate.validUntil, t.lang)}</span> : null}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {b.canCancel ? <button className="btn btn-ghost btn-sm" onClick={async () => {
            if (!confirm(t("trn.confirmCancel"))) return;
            try { await api(`/portal/training/${b.id}/cancel`, { body: {} }); toast(t("common.saved")); void load(); } catch (e) { toast(errorText(e), true); }
          }}>{t("trn.cancel")}</button> : null}
        </section>
      ))}
    </>
  );
}
